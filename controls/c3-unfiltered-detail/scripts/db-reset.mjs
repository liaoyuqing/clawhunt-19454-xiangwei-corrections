// 重建本地 SQLite 数据库并写入合成种子数据。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');
const dbFile = process.env.DATABASE_PATH || path.join(dataDir, 'corrections.db');

for (const suffix of ['', '-wal', '-shm']) {
  try { fs.rmSync(dbFile + suffix, { force: true }); } catch {}
}

const db = new DatabaseSync(dbFile);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec(fs.readFileSync(path.join(dataDir, 'schema.sql'), 'utf8'));
const seed = JSON.parse(fs.readFileSync(path.join(dataDir, 'seed.json'), 'utf8'));

db.exec('BEGIN IMMEDIATE');
try {
  for (const c of seed.corrections) {
    const info = db.prepare(
      'INSERT INTO corrections (slug, title, body, source_note, status, revision, published_at, retracted_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(c.slug, c.title, c.body, c.sourceNote, c.status, c.revision, c.publishedAt, c.retractedAt, c.createdAt, c.updatedAt);
    const id = Number(info.lastInsertRowid);
    for (const e of c.events) {
      db.prepare('INSERT INTO publication_events (correction_id, kind, revision, created_at) VALUES (?, ?, ?, ?)').run(id, e.kind, e.revision, e.at);
    }
    for (const r of c.revisions) {
      db.prepare('INSERT INTO correction_revisions (correction_id, revision, title, body, source_note, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, r.revision, r.title, r.body, r.sourceNote, r.createdAt);
    }
  }
  db.exec('COMMIT');
} catch (error) {
  db.exec('ROLLBACK');
  throw error;
}
db.close();
console.log('[db:reset] seeded ' + seed.corrections.length + ' corrections into ' + dbFile);
