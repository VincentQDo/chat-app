// Forward only paging parameters. Membership always comes from the verified session.
export function historyQuery(query, scope) {
  const params = new URLSearchParams(scope);
  for (const key of ["cursor", "limit"]) {
    if (query[key] !== undefined) {
      if (typeof query[key] !== "string") throw Object.assign(new Error("Invalid history query"), { status: 400 });
      params.set(key, query[key]);
    }
  }
  return params;
}
