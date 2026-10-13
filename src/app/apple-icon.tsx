import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// Home-screen icon for iPhone and iPad.
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#13294b" }}>
        <div style={{ width: 104, height: 88, border: "11px solid white", borderRadius: 12, display: "flex", flexDirection: "column" }}>
          <div style={{ height: 14, borderBottom: "11px solid white" }} />
          <div style={{ flex: 1, display: "flex", justifyContent: "flex-end", alignItems: "flex-end", padding: 8 }}>
            <div style={{ width: 22, height: 22, borderRadius: 11, background: "#e86100" }} />
          </div>
        </div>
      </div>
    ),
    size,
  );
}
