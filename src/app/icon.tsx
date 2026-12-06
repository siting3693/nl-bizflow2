import { ImageResponse } from "next/og";

export const size = { width: 32, height: 32 };
export const contentType = "image/png";

/**
 * Favicon served from /icon via the App Router icon convention.
 * Navy rounded square with the golden bolt mark — matches the brand mark.
 */
export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#202B3C",
          borderRadius: 8,
          color: "#F5C542",
          fontSize: 22,
          fontWeight: 700,
        }}
      >
        ⚡
      </div>
    ),
    { ...size }
  );
}
