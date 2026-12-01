export function createGuestProvider(databaseRequest) {
  async function request(path, body) {
    const response = await databaseRequest(`/guest-sessions${path}`, { method: "POST", body });
    if (path === "/resolve" && response.status === 404) return null;
    if (!response.ok) throw new Error("Guest session storage unavailable");
    return response.status === 204 ? null : response.json();
  }

  return {
    joinGuest: (username) => request("", { username }),
    resolveSession: (token) => request("/resolve", { token }),
    signOut: (token) => request("/revoke", { token }),
  };
}
