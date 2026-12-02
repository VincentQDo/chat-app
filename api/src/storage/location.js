import { fileURLToPath } from "node:url";
import path from "node:path";

// Preserve the existing local checkout's database when DB_DIR is unset.
export const dataDirectory = process.env.DB_DIR || fileURLToPath(new URL("../../../database/data/", import.meta.url));
export const databaseFile = path.join(dataDirectory, "data.db");
