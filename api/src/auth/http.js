import { Router } from "express";

export function bearerToken(request) {
  return /^Bearer ([^\s]+)$/i.exec(request.get("Authorization") ?? "")?.[1];
}

// Express 4 needs rejected route promises forwarded to its error handler.
export function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

export function requireSession(provider) {
  return asyncHandler(async (req, res, next) => {
    const token = bearerToken(req);
    const session = token && await provider.resolveSession(token);
    if (!session) {
      return res.status(401).json({ error: "Authentication required" });
    }
    res.locals.session = session;
    next();
  });
}

export function authRouter(provider, onSignOut) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  router.post("/guest", asyncHandler(async (req, res) => {
    if (!provider.joinGuest) return res.sendStatus(404);
    const username = req.body?.username;
    if (typeof username !== "string" || !username.trim() || username.length > 40) {
      return res.status(400).json({ error: "Choose a username between 1 and 40 characters." });
    }
    res.status(201).json(await provider.joinGuest(username.trim()));
  }));

  router.post("/sign-in", asyncHandler(async (req, res) => {
    if (!provider.signIn) return res.sendStatus(404);
    const { email, password } = req.body ?? {};
    if (typeof email !== "string" || typeof password !== "string") {
      return res.status(400).json({ error: "Email and password are required" });
    }
    const session = await provider.signIn({ email, password });
    if (!session) return res.status(401).json({ error: "Invalid email or password" });
    res.json(session);
  }));

  router.get("/session", requireSession(provider), (_req, res) => {
    res.json(res.locals.session);
  });

  router.post("/sign-out", asyncHandler(async (req, res) => {
    const token = bearerToken(req);
    if (token) {
      await provider.signOut(token);
      onSignOut(token);
    }
    res.status(204).end();
  }));

  return router;
}
