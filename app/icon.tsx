import { ImageResponse } from "next/og";
import { LogoIcon } from "@/components/Icons";

// The browser tab icon (favicon). Next.js turns this file into a PNG and adds the <link> tag for us.
export const size = { width: 32, height: 32 };
export const contentType = "image/png";

const Icon = () => {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#18181b",
          borderRadius: 8,
        }}
      >
        {/* "currentColor" doesn't work here, so we set the stroke colour directly. */}
        <LogoIcon size={24} stroke="#ffffff" />
      </div>
    ),
    size,
  );
};

export default Icon;
