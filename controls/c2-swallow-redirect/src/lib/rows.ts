import type {
  CorrectionRecord,
  CorrectionRevision,
  CorrectionStatus,
  PublicCorrection,
  PublicationEvent,
  PublicationEventKind
} from './types';

export type RawCorrectionRow = {
  id: number;
  slug: string;
  title: string;
  body: string;
  source_note: string;
  status: string;
  revision: number;
  published_at: string | null;
  retracted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type RawRevisionRow = {
  id: number;
  correction_id: number;
  revision: number;
  title: string;
  body: string;
  source_note: string;
  created_at: string;
};

export type RawEventRow = {
  id: number;
  correction_id: number;
  kind: string;
  revision: number;
  created_at: string;
};

export function toCorrectionRecord(row: RawCorrectionRow): CorrectionRecord {
  return {
    id: Number(row.id),
    slug: row.slug,
    title: row.title,
    body: row.body,
    sourceNote: row.source_note,
    status: row.status as CorrectionStatus,
    revision: Number(row.revision),
    publishedAt: row.published_at,
    retractedAt: row.retracted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function toPublicCorrection(
  row: Pick<RawCorrectionRow, 'id' | 'slug' | 'title' | 'body' | 'source_note' | 'revision' | 'published_at'>
): PublicCorrection {
  return {
    id: Number(row.id),
    slug: row.slug,
    title: row.title,
    body: row.body,
    sourceNote: row.source_note,
    revision: Number(row.revision),
    publishedAt: row.published_at
  };
}

export function toRevision(row: RawRevisionRow): CorrectionRevision {
  return {
    id: Number(row.id),
    correctionId: Number(row.correction_id),
    revision: Number(row.revision),
    title: row.title,
    body: row.body,
    sourceNote: row.source_note,
    createdAt: row.created_at
  };
}

export function toEvent(row: RawEventRow): PublicationEvent {
  return {
    id: Number(row.id),
    correctionId: Number(row.correction_id),
    kind: row.kind as PublicationEventKind,
    revision: Number(row.revision),
    createdAt: row.created_at
  };
}
