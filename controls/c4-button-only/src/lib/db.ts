import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { seedIfEmpty } from './seed';

const globalForDb = globalThis as unknown as { __xiangweiDb?: DatabaseSync };

export function databasePath(): string {
  return process.env.DATABASE_PATH || path.join(process.cwd(), 'data', 'corrections.db');
}

export function createDb(file: string): DatabaseSync {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  const schema = fs.readFileSync(path.join(process.cwd(), 'data', 'schema.sql'), 'utf8');
  db.exec(schema);
  seedIfEmpty(db);
  return db;
}

export function getDb(): DatabaseSync {
  if (!globalForDb.__xiangweiDb) {
    globalForDb.__xiangweiDb = createDb(databasePath());
  }
  return globalForDb.__xiangweiDb;
}
