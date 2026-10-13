import "server-only";
import { inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
import { setSettings } from "@/lib/settings";

// The department's Slack channel and Instagram account, shown on the
// Dashboard. An administrator pastes a Slack bot token and channel ID, and an
// Instagram access token, on Admin settings. Tokens stay on the server.

const KEYS = ["slackToken", "slackChannel", "slackChannelName", "igToken", "igTokenSavedAt", "igUsername"] as const;
type Key = (typeof KEYS)[number];

async function read(): Promise<Partial<Record<Key, string>>> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, [...KEYS]));
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

/** What Admin settings shows: whether each is connected, never the tokens. */
export async function socialStatus() {
  const s = await read();
  return {
    slack: s.slackToken && s.slackChannel ? { channel: s.slackChannelName ?? s.slackChannel } : null,
    instagram: s.igToken ? { username: s.igUsername ?? "" } : null,
  };
}

// Both services limit how often they can be asked, so answers are kept for a minute.
const cache = new Map<string, { at: number; value: unknown }>();
async function cached<T>(key: string, load: () => Promise<T>, ms = 60_000): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ms) return hit.value as T;
  const value = await load();
  cache.set(key, { at: Date.now(), value });
  return value;
}
export function clearSocialCache() {
  cache.clear();
}

// ---- Slack ----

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

/** Checks a token and channel before saving them; returns the channel's name. */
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
export type SlackFeed = { channel: string; channelId: string; messages: SlackMessage[] } | { error: string } | null;

type SlackUser = { name: string; avatar: string | null };
async function slackUser(token: string, id: string): Promise<SlackUser> {
  return cached(
    `slack-user:${id}`,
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

/** The newest messages in the department channel, or null when Slack isn't set up. */
export async function slackFeed(limit = 8): Promise<SlackFeed> {
  const s = await read();
  if (!s.slackToken || !s.slackChannel) return null;
  const token = s.slackToken;
  const channel = s.slackChannel;
  try {
    return await cached(`slack:${channel}`, async () => {
      const r = await slack<{
        messages?: {
          ts: string;
          user?: string;
          bot_id?: string;
          username?: string;
          subtype?: string;
          text?: string;
          files?: unknown[];
          reply_count?: number;
        }[];
      }>(token, "conversations.history", { channel, limit: String(limit + 10) });
      if (!r.ok) return { error: slackError(r.error) };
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
      return { channel: s.slackChannelName ?? channel, channelId: channel, messages };
    });
  } catch {
    return { error: "Couldn't reach Slack just now." };
  }
}

// ---- Instagram ----

const IG = "https://graph.instagram.com";

/** Checks an Instagram access token before saving it; returns the account's username. */
export async function checkInstagram(token: string): Promise<{ username?: string; error?: string }> {
  try {
    const res = await fetch(`${IG}/me?${new URLSearchParams({ fields: "username", access_token: token })}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const body = await res.json();
    if (!res.ok || !body.username) return { error: `Instagram didn't accept that token${body.error?.message ? `: ${body.error.message}` : "."}` };
    return { username: body.username };
  } catch {
    return { error: "Couldn't reach Instagram just now." };
  }
}

// Instagram tokens last 60 days; swapping one in for a fresh one every week keeps it alive.
async function freshInstagramToken(token: string, savedAt: number) {
  if (Date.now() - savedAt < 7 * 24 * 3600_000) return token;
  try {
    const res = await fetch(`${IG}/refresh_access_token?${new URLSearchParams({ grant_type: "ig_refresh_token", access_token: token })}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const body = await res.json();
    if (res.ok && body.access_token) {
      await setSettings({ igToken: body.access_token, igTokenSavedAt: String(Date.now()) });
      return body.access_token as string;
    }
  } catch {}
  return token;
}

export type InstagramPost = { id: string; image: string; caption: string; link: string; video: boolean; at: Date };
export type InstagramFeed = { username: string; posts: InstagramPost[] } | { error: string } | null;

/** The account's newest posts, or null when Instagram isn't set up. */
export async function instagramFeed(limit = 6): Promise<InstagramFeed> {
  const s = await read();
  if (!s.igToken) return null;
  const savedAt = Number(s.igTokenSavedAt ?? 0);
  try {
    return await cached(
      "instagram",
      async () => {
        const token = await freshInstagramToken(s.igToken!, savedAt);
        const res = await fetch(
          `${IG}/me/media?${new URLSearchParams({
            fields: "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp",
            limit: String(limit),
            access_token: token,
          })}`,
          { cache: "no-store", signal: AbortSignal.timeout(8000) },
        );
        const body = await res.json();
        if (!res.ok) return { error: "Instagram stopped accepting the saved token. An administrator can paste a new one on Admin settings." };
        const posts: InstagramPost[] = (body.data ?? [])
          .map(
            (p: {
              id: string;
              caption?: string;
              media_type: string;
              media_url?: string;
              thumbnail_url?: string;
              permalink: string;
              timestamp: string;
            }) => ({
              id: p.id,
              image: p.media_type === "VIDEO" ? (p.thumbnail_url ?? "") : (p.media_url ?? ""),
              caption: p.caption ?? "",
              link: p.permalink,
              video: p.media_type === "VIDEO",
              at: new Date(p.timestamp),
            }),
          )
          .filter((p: InstagramPost) => p.image);
        return { username: s.igUsername ?? "", posts };
      },
      5 * 60_000,
    );
  } catch {
    return { error: "Couldn't reach Instagram just now." };
  }
}
