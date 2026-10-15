import { ImageResponse } from "next/og";
import { getBranding, getLogo } from "@/lib/settings";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";
// Admin settings can change the colors and logo at any time.
export const dynamic = "force-dynamic";

/**
 * Home-screen icon for iPhone and iPad, in the department's header color with
 * its logo when one is set (Jake, 2026-10-15). Phones keep the icon from when
 * the app was added to the home screen.
 */
export default async function AppleIcon() {
  const [{ navColor, navText, topColor }, logo] = await Promise.all([getBranding(), getLogo()]);
  const image =
    logo && ["image/png", "image/jpeg", "image/svg+xml"].includes(logo.type) ? `data:${logo.type};base64,${logo.data.toString("base64")}` : null;
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: navColor }}>
      {image ? (
        // eslint-disable-next-line jsx-a11y/alt-text
        <img src={image} style={{ maxWidth: 140, maxHeight: 140, objectFit: "contain" }} />
      ) : (
        <div style={{ width: 104, height: 88, border: `11px solid ${navText}`, borderRadius: 12, display: "flex", flexDirection: "column" }}>
          <div style={{ height: 14, borderBottom: `11px solid ${navText}` }} />
          <div style={{ flex: 1, display: "flex", justifyContent: "flex-end", alignItems: "flex-end", padding: 8 }}>
            <div style={{ width: 22, height: 22, borderRadius: 11, background: topColor ?? "#e86100" }} />
          </div>
        </div>
      )}
    </div>,
    size,
  );
}
