import { isDemo } from "@/lib/demo-mode";

/**
 * Demo site only (Jake, 2026-10-15): the app inside a phone-sized frame, so a
 * prospect on a computer sees exactly what crew see on their phones. The frame
 * is a plain page (no app sidebar) holding the real app at 390 × 844.
 */
export async function GET(req: Request) {
  if (!isDemo()) return new Response("Not found", { status: 404 });
  const raw = new URL(req.url).searchParams.get("path") ?? "/";
  // Only pages on this site, never another site or this page inside itself.
  const path = raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/phone-view") ? raw : "/";
  const src = JSON.stringify(path).replace(/</g, "\\u003c");
  return new Response(page(src), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

const page = (src: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>CallTime · Phone view</title>
<style>
  * { box-sizing: border-box }
  html, body { height: 100% }
  body { margin: 0; background: #0b1220; color: #e2e8f0; font: 14px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; display: flex; flex-direction: column; overflow: hidden }
  header { display: flex; align-items: center; gap: 16px; padding: 12px 20px; flex-wrap: wrap }
  header b { font-size: 16px }
  header span { color: #94a3b8 }
  header a { margin-left: auto; color: #0b1220; background: #fcd34d; text-decoration: none; font-weight: 600; padding: 8px 14px; border-radius: 8px }
  header a:focus-visible { outline: 3px solid #fff; outline-offset: 2px }
  main { flex: 1; display: grid; place-items: center; min-height: 0 }
  .phone { width: 414px; height: 892px; padding: 36px 12px 12px; border-radius: 56px; background: #1e293b; box-shadow: 0 0 0 2px #334155, 0 30px 80px rgba(0,0,0,.6); transform-origin: center center; position: relative }
  .phone::before { content: ""; position: absolute; top: 14px; left: 50%; width: 64px; height: 8px; margin-left: -32px; border-radius: 4px; background: #0b1220 }
  iframe { width: 390px; height: 844px; border: 0; border-radius: 10px 10px 44px 44px; background: #fff; display: block }
</style></head>
<body>
<header><b>Phone view</b><span>This is exactly what crew see on their phones. Tap around like you would on yours.</span><a id="back" href="/">Back to computer view</a></header>
<main><div class="phone" id="phone"><iframe id="app" title="CallTime on a phone"></iframe></div></main>
<script>
  const app = document.getElementById("app"), phone = document.getElementById("phone"), back = document.getElementById("back");
  app.src = ${src};
  // Shrink the phone to fit short windows.
  const fit = () => { const s = Math.min(1, (innerHeight - 90) / 892, (innerWidth - 32) / 414); phone.style.transform = "scale(" + s + ")"; };
  addEventListener("resize", fit); fit();
  // Keep the address and the way back in step with the page shown in the phone.
  let last = "";
  const sync = () => {
    try {
      const l = app.contentWindow.location, here = l.pathname + l.search;
      if (here === last || l.href === "about:blank") return;
      last = here;
      back.href = here;
      history.replaceState(null, "", "/phone-view?path=" + encodeURIComponent(here));
    } catch {}
  };
  app.addEventListener("load", sync);
  setInterval(sync, 700);
</script>
</body></html>`;
