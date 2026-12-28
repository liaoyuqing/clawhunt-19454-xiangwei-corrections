import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

type SeedEvent = { kind: 'published' | 'revised' | 'retracted'; revision: number; at: string };
type SeedRevision = { revision: number; title: string; body: string; sourceNote: string; createdAt: string };
type SeedCorrection = {
  slug: string;
  title: string;
  body: string;
  sourceNote: string;
  status: 'draft' | 'published' | 'retracted';
  revision: number;
  publishedAt: string | null;
  retractedAt: string | null;
  createdAt: string;
  updatedAt: string;
  events: SeedEvent[];
  revisions: SeedRevision[];
};

export type SeedFile = {
  generatedAt: string;
  publication: string;
  notice: string;
  corrections: SeedCorrection[];
};

export function loadSeed(): SeedFile {
  const file = path.join(process.cwd(), 'data', 'seed.json');
  return JSON.parse(fs.readFileSync(file, 'utf8')) as SeedFile;
}

export function seedIfEmpty(db: DatabaseSync): void {
  const row = db.prepare('SELECT COUNT(*) AS n FROM corrections').get() as unknown as { n: number };
  if (Number(row.n) > 0) return;
  const seed = loadSeed();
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
}
