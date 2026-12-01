import express from "express";
import { initializeDatabase } from "./db/database.js";
import messageRouter from "./routes/messages.js";
import conversations from "./routes/conversations.js";
import guestSessions from "./routes/guest-sessions.js";

const app = express();
const port = Number(process.env.PORT || 8000);
const host = process.env.HOST || "127.0.0.1";
const apiKey = process.env.API_KEY;

if (!apiKey) throw new Error("API_KEY is required and must match the chat API.");
await initializeDatabase();

app.use((req, res, next) => {
  if (req.get("x-api-key") !== apiKey) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  next();
});

app.use(express.json());
app.get("/health", (_req, res) => res.sendStatus(200));
app.use("/guest-sessions", guestSessions);
app.use("/conversations", conversations);
app.use("/messages", messageRouter);
app.use((error, _req, res, _next) => {
  if (error.status >= 400 && error.status < 500) {
    return res.status(error.status).json({ error: "Invalid request" });
  }
  console.error("[database] Request failed", error.message);
  res.status(500).json({ error: "Database request failed" });
});

app.listen(port, host, () => console.log(`Listening on http://${host}:${port}`));
