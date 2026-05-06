import pg from 'pg';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { join, dirname } from 'path';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

export async function runMigrations(): Promise<void> {
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const migrationPath = join(__dirname, '../../migrations/001_init.sql');
  const sql = readFileSync(migrationPath, 'utf-8');
  await pool.query(sql);
  console.log('[db] migrations applied');
}

export async function healthCheck(): Promise<boolean> {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}
