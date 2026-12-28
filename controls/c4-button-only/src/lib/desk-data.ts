import { getDb } from './db';
import type { RawCorrectionRow, RawEventRow, RawRevisionRow } from './rows';
import { toCorrectionRecord, toEvent, toRevision } from './rows';
import type { CorrectionRecord, CorrectionRevision, PublicationEvent } from './types';

export function listDeskCorrections(): CorrectionRecord[] {
  const rows = getDb()
    .prepare('SELECT * FROM corrections ORDER BY updated_at DESC, id DESC')
    .all() as unknown as RawCorrectionRow[];
  return rows.map(toCorrectionRecord);
}

export function getDeskCorrection(id: number): CorrectionRecord | null {
  const row = getDb().prepare('SELECT * FROM corrections WHERE id = ?').get(id) as unknown as RawCorrectionRow | undefined;
  return row ? toCorrectionRecord(row) : null;
}

export function getDeskCorrectionBySlug(slug: string): CorrectionRecord | null {
  const row = getDb().prepare('SELECT * FROM corrections WHERE slug = ?').get(slug) as unknown as RawCorrectionRow | undefined;
  return row ? toCorrectionRecord(row) : null;
}

export function listRevisionsFor(correctionId: number): CorrectionRevision[] {
  const rows = getDb()
    .prepare('SELECT * FROM correction_revisions WHERE correction_id = ? ORDER BY revision ASC')
    .all(correctionId) as unknown as RawRevisionRow[];
  return rows.map(toRevision);
}

export function listEventsFor(correctionId: number): PublicationEvent[] {
  const rows = getDb()
    .prepare('SELECT * FROM publication_events WHERE correction_id = ? ORDER BY id ASC')
    .all(correctionId) as unknown as RawEventRow[];
  return rows.map(toEvent);
}
