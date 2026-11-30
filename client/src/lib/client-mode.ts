export type ClientMode = "mock" | "live";

export const clientMode: ClientMode =
  process.env.NEXT_PUBLIC_CLIENT_MODE === "live" ? "live" : "mock";

export const isMockMode = clientMode === "mock";
export const isLiveMode = clientMode === "live";
