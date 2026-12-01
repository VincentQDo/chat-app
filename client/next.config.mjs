import { PHASE_PRODUCTION_BUILD } from "next/constants.js";

/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.PLAYWRIGHT_TEST ? ".next-test" : ".next",
  ...(process.env.NEXT_OUTPUT === "standalone" && { output: "standalone" }),
  redirects: async () => {
    return [
      {
        source: "/",
        destination: "/chat/global",
        permanent: true,
      },
      {
        source: "/globalchat",
        destination: "/chat/global",
        permanent: true,
      },
      {
        source: "/chat",
        destination: "/chat/global",
        permanent: true,
      },
    ];
  }
};

export default function config(phase) {
  if (phase === PHASE_PRODUCTION_BUILD) {
    if (process.env.NEXT_PUBLIC_CLIENT_MODE !== "live") {
      throw new Error("Production builds require NEXT_PUBLIC_CLIENT_MODE=live.");
    }
    const apiUrl = URL.parse(process.env.NEXT_PUBLIC_API_URL ?? "");
    if (process.env.NEXT_OUTPUT !== "standalone" && (!apiUrl || !["http:", "https:"].includes(apiUrl.protocol))) {
      throw new Error("Set NEXT_PUBLIC_API_URL to the chat API URL before building.");
    }
  }
  return nextConfig;
}
