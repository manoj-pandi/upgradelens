import { ImageResponse } from "next/og";
import { LogoIcon } from "@/components/Icons";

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
        <LogoIcon size={24} stroke="#ffffff" />
      </div>
    ),
    size,
  );
};

export default Icon;
