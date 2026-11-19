import "server-only";
import { inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
import { decryptSecret, encryptSecret, isEncrypted } from "@/lib/secret-box";
import { setSettings } from "@/lib/settings";

// The department's Slack channels, shown on the Dashboard. An administrator
// pastes a Slack bot token and one or more channel IDs on Admin settings.
// The token stays on the server, encrypted in the database (src/lib/secret-box.ts).

export type SlackChannel = { id: string; name: string };

async function read() {
  const db = await getDb();
  const rows = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, ["slackToken", "slackChannels"]));
  const get = (k: string) => rows.find((r) => r.key === k)?.value;
  let channels: SlackChannel[] = [];
  try {
    channels = JSON.parse(get("slackChannels") ?? "[]");
  } catch {}
  return { token: await readToken(get("slackToken")), channels };
}

/** The saved token, decrypted (src/lib/secret-box.ts). One saved before encryption is encrypted now. */
async function readToken(saved: string | undefined) {
  if (!saved) return null;
  if (!isEncrypted(saved)) {
    await setSettings({ slackToken: encryptSecret(saved) }).catch((e) => console.error("Couldn't encrypt the Slack token:", e));
    return saved;
  }
  try {
    return decryptSecret(saved);
  } catch {
    console.error("The saved Slack token can't be decrypted (SETTINGS_ENCRYPTION_KEY or SESSION_SECRET changed?). Connect Slack again.");
    return null;
  }
}

/** What Admin settings shows: whether a token is saved and which channels, never the token. */
export async function slackStatus() {
  const { token, channels } = await read();
  return { hasToken: !!token, channels };
}
export const savedSlackToken = async () => (await read()).token;

// Slack limits how often it can be asked, so answers are kept for a minute.
const cache = new Map<string, { at: number; value: unknown }>();
async function cached<T>(key: string, load: () => Promise<T>, ms = 60_000): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ms) return hit.value as T;
  const value = await load();
  cache.set(key, { at: Date.now(), value });
  return value;
}
export function clearSlackCache() {
  cache.clear();
}

async function slack<T>(token: string, method: string, params: Record<string, string>): Promise<T & { ok: boolean; error?: string }> {
  const res = await fetch(`https://slack.com/api/${method}?${new URLSearchParams(params)}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  return res.json();
}

const SLACK_ERRORS: Record<string, string> = {
  invalid_auth: "Slack didn't accept that token. Copy the Bot User OAuth Token (it starts with xoxb-).",
  not_authed: "Slack didn't accept that token. Copy the Bot User OAuth Token (it starts with xoxb-).",
  account_inactive: "That Slack app was removed or turned off.",
  token_revoked: "That Slack token was revoked. Reinstall the app and copy the new token.",
  channel_not_found: "Slack can't find that channel. Check the channel ID, and for a private channel invite the app first.",
  not_in_channel: "The app isn't in that channel yet. In the channel, type /invite @ and the app's name.",
  missing_scope:
    "The app is missing a permission. Add channels:history, groups:history, channels:read, groups:read and users:read, then reinstall it.",
};
export const slackError = (code?: string) => SLACK_ERRORS[code ?? ""] ?? `Slack said: ${code ?? "no answer"}.`;

/** Checks a token can read a channel before saving it; returns the channel's name. */
export async function checkSlack(token: string, channel: string): Promise<{ name?: string; error?: string }> {
  try {
    const info = await slack<{ channel?: { name: string } }>(token, "conversations.info", { channel });
    if (!info.ok) return { error: slackError(info.error) };
    const history = await slack<object>(token, "conversations.history", { channel, limit: "1" });
    if (!history.ok) return { error: slackError(history.error) };
    return { name: info.channel?.name };
  } catch {
    return { error: "Couldn't reach Slack just now. Try again in a minute." };
  }
}

export type SlackMessage = { ts: string; at: Date; name: string; avatar: string | null; text: string; files: number; replies: number };
export type SlackChannelFeed = { id: string; name: string; messages: SlackMessage[] } | { id: string; name: string; error: string };

type SlackUser = { name: string; avatar: string | null };
async function slackUser(token: string, id: string): Promise<SlackUser> {
  return cached(
    `user:${id}`,
    async () => {
      const r = await slack<{
        user?: { real_name?: string; name: string; profile?: { display_name?: string; real_name?: string; image_48?: string } };
      }>(token, "users.info", { user: id });
      const u = r.user;
      return {
        name: u?.profile?.display_name || u?.profile?.real_name || u?.real_name || u?.name || "Someone",
        avatar: u?.profile?.image_48 ?? null,
      };
    },
    60 * 60_000,
  );
}

// Slack writes links as <url|label>, mentions as <@U123>, and escapes &, < and >.
async function slackText(token: string, text: string) {
  const ids = [...new Set([...text.matchAll(/<@([A-Z0-9]+)(?:\|[^>]*)?>/g)].map((m) => m[1]))];
  const names = new Map(await Promise.all(ids.map(async (id) => [id, (await slackUser(token, id)).name] as const)));
  return text
    .replace(/<@([A-Z0-9]+)(?:\|[^>]*)?>/g, (_, id) => `@${names.get(id) ?? "someone"}`)
    .replace(/<#[A-Z0-9]+\|([^>]*)>/g, "#$1")
    .replace(/<!(here|channel|everyone)>/g, "@$1")
    .replace(/<!subteam\^[A-Z0-9]+\|([^>]*)>/g, "$1")
    .replace(/<((?:https?|mailto):[^|>]+)\|([^>]+)>/g, "$2 ($1)")
    .replace(/<((?:https?|mailto):[^>]+)>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

const SKIP = new Set(["channel_join", "channel_leave", "channel_topic", "channel_purpose", "channel_name", "bot_add", "bot_remove"]);

async function channelFeed(token: string, channel: SlackChannel, limit: number): Promise<SlackChannelFeed> {
  try {
    return await cached(`history:${channel.id}`, async () => {
      const r = await slack<{
        messages?: { ts: string; user?: string; username?: string; subtype?: string; text?: string; files?: unknown[]; reply_count?: number }[];
      }>(token, "conversations.history", { channel: channel.id, limit: String(limit + 10) });
      if (!r.ok) return { ...channel, error: slackError(r.error) };
      const kept = (r.messages ?? []).filter((m) => !SKIP.has(m.subtype ?? "")).slice(0, limit);
      const messages = await Promise.all(
        kept.map(async (m) => {
          const who = m.user ? await slackUser(token, m.user) : { name: m.username ?? "Bot", avatar: null };
          return {
            ts: m.ts,
            at: new Date(Number(m.ts) * 1000),
            name: who.name,
            avatar: who.avatar,
            text: await slackText(token, m.text ?? ""),
            files: m.files?.length ?? 0,
            replies: m.reply_count ?? 0,
          };
        }),
      );
      return { ...channel, messages };
    });
  } catch {
    return { ...channel, error: "Couldn't reach Slack just now." };
  }
}

/** The newest messages in each department channel, or null when Slack isn't set up. */
export async function slackFeeds(limit = 8): Promise<SlackChannelFeed[] | null> {
  const { token, channels } = await read();
  if (!token || !channels.length) return null;
  return Promise.all(channels.map((c) => channelFeed(token, c, limit)));
}

/** Saves the token (encrypted) and channels from Admin settings › Integration › Slack. */
export async function saveSlackConnection(token: string, channels: SlackChannel[]) {
  await setSettings({ slackToken: encryptSecret(token), slackChannels: JSON.stringify(channels) });
  clearSlackCache();
}

/** Disconnects Slack: the token and channels are deleted. */
export async function removeSlackConnection() {
  await setSettings({ slackToken: null, slackChannels: null, slackChannel: null, slackChannelName: null });
  clearSlackCache();
}
