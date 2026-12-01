export function getBackendBaseUrl() {
  const runtimeUrl = document.querySelector<HTMLMetaElement>('meta[name="chat-api-url"]')?.content;
  return (runtimeUrl || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080").replace(/\/$/, "");
}

export function fetchData(path: string, token?: string, options?: RequestInit) {
  const headers = new Headers(options?.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(`${getBackendBaseUrl()}${path}`, { ...options, headers });
}
