import fs from "fs";
import sqlite from "sqlite3";
import { dataDirectory as DATA_DIR, databaseFile as DB_FILE } from "./location.js";
import { MigrationManager } from "./migration-manager.js";

// Ensure data directory exists
fs.mkdirSync(DATA_DIR, { recursive: true });

// Create database connection
const db = new sqlite.Database(DB_FILE, (err) => {
  console.log("Trying to access the database at", DB_FILE);
  if (err) {
    console.error("❌ DB connection error:", err.message);
    process.exit(1);
  } else {
    console.log("✅ DB connection established");
  }
});

export async function initializeDatabase() {
  const migrationManager = new MigrationManager(db);
  await migrationManager.runMigrations();
}

export default db;
