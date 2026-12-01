import fs from "fs";
import path from "path";
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MIGRATION_TRACKER_SQL_FILE_NAME = 'migration-tracker.sql';

/**
 * Migration manager to handle database schema changes
 */
export class MigrationManager {
  constructor(/** @type {import('sqlite3').Database} */ db) {
    this.db = db;
    this.migrationsDir = path.join(__dirname, '../migrations');
  }

  /**
   * Initialize the migration system by creating the tracker table
   */
  async initialize() {
    return new Promise((resolve, reject) => {
      const trackerSql = fs.readFileSync(
        path.join(this.migrationsDir, MIGRATION_TRACKER_SQL_FILE_NAME),
        'utf8'
      );

      this.db.exec(trackerSql, (err) => {
        if (err) {
          console.error('Failed to initialize migration tracker:', err);
          reject(err);
        } else {
          console.log('Migration tracker initialized');
          resolve();
        }
      });
    });
  }

  /**
   * Get list of applied migrations
   */
  async getAppliedMigrations() {
    return new Promise((resolve, reject) => {
      this.db.all(
        'SELECT version FROM schema_migrations ORDER BY version',
        [],
        (err, rows) => {
          if (err) {
            reject(err);
          } else {
            resolve(rows.map(row => row.version));
          }
        }
      );
    });
  }

  /**
   * Get list of available migration files
   */
  getAvailableMigrations() {
    const files = fs.readdirSync(this.migrationsDir)
      .filter(file => file.endsWith('.sql') && file !== 'migration-tracker.sql')
      .sort((a, b) => {
        if (a === 'initial-schema.sql') return -1;
        if (b === 'initial-schema.sql') return 1;
        return a.localeCompare(b);
      });

    return files.map(file => {
      const version = file.replace('.sql', '');
      return {
        version,
        filename: file,
        path: path.join(this.migrationsDir, file)
      };
    });
  }

  /**
   * Apply a single migration
   */
  async applyMigration(migration) {
    const sql = fs.readFileSync(migration.path, 'utf8');
    const exec = (statement) => new Promise((resolve, reject) => {
      this.db.exec(statement, (error) => error ? reject(error) : resolve());
    });

    const firstRow = (statement) => new Promise((resolve, reject) => {
      this.db.get(statement, (error, row) => error ? reject(error) : resolve(row));
    });
    // Rebuilding a parent table with enforcement on would cascade its DROP into child tables.
    const rebuild = sql.trimStart().split('\n', 1)[0].trimEnd() === '-- rebuild-referenced-table';
    const restoreForeignKeys = rebuild && (await firstRow('PRAGMA foreign_keys')).foreign_keys === 1;
    if (restoreForeignKeys) await exec('PRAGMA foreign_keys = OFF');
    let transactionOpen = false;
    try {
      await exec('BEGIN IMMEDIATE');
      transactionOpen = true;
      const applied = await this.getAppliedMigrations();
      if (!applied.includes(migration.version)) {
        await exec(sql);
        if (restoreForeignKeys && await firstRow('PRAGMA foreign_key_check')) {
          throw new Error(`Foreign key violation in migration ${migration.version}`);
        }
        await new Promise((resolve, reject) => {
          this.db.run(
            'INSERT INTO schema_migrations (version, description) VALUES (?, ?)',
            [migration.version, `Migration: ${migration.version}`],
            (error) => error ? reject(error) : resolve()
          );
        });
      }
      await exec('COMMIT');
      transactionOpen = false;
      if (!applied.includes(migration.version)) console.log(`✓ Applied migration: ${migration.version}`);
    } catch (error) {
      try {
        if (transactionOpen) await exec('ROLLBACK');
      } catch (rollbackError) {
        console.error('Migration rollback failed:', rollbackError.message);
      }
      throw error;
    } finally {
      if (restoreForeignKeys) await exec('PRAGMA foreign_keys = ON');
    }
  }

  /**
   * Run all pending migrations
   */
  async runMigrations() {
    try {
      console.log('🚀 Starting database migrations...');

      await this.initialize();
      const appliedMigrations = await this.getAppliedMigrations();
      const availableMigrations = this.getAvailableMigrations();

      const pendingMigrations = availableMigrations.filter(
        migration => !appliedMigrations.includes(migration.version)
      );

      if (pendingMigrations.length === 0) {
        console.log('✓ No pending migrations');
        return;
      }

      console.log(`📋 Found ${pendingMigrations.length} pending migration(s)`);

      for (const migration of pendingMigrations) {
        await this.applyMigration(migration);
      }

      console.log('✅ All migrations completed successfully');

    } catch (error) {
      console.error('❌ Migration failed:', error);
      throw error;
    }
  }

  /**
   * Create a new migration file
   */
  createMigration(name) {
    const timestamp = new Date().toISOString()
      .replace(/[-:]/g, '')
      .replace(/\..+/, '')
      .replace('T', '_');

    const filename = `${timestamp}_${name.replace(/[^a-zA-Z0-9]/g, '_')}.sql`;
    const filepath = path.join(this.migrationsDir, filename);

    const template = `-- Migration: ${filename}
-- Description: ${name}

-- Add your SQL commands here
-- Example:
-- ALTER TABLE users ADD COLUMN email TEXT;

-- Don't forget to add indexes if needed
-- CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
`;

    fs.writeFileSync(filepath, template);
    console.log(`📝 Created migration file: ${filename}`);
    return filepath;
  }
}
