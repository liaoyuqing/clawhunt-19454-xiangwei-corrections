export type CorrectionStatus = 'draft' | 'published' | 'retracted';

export type CorrectionRecord = {
  id: number;
  slug: string;
  title: string;
  body: string;
  sourceNote: string;
  status: CorrectionStatus;
  revision: number;
  publishedAt: string | null;
  retractedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PublicCorrection = {
  id: number;
  slug: string;
  title: string;
  body: string;
  sourceNote: string;
  revision: number;
  publishedAt: string | null;
};

export type PublicationEventKind = 'published' | 'revised' | 'retracted';

export type PublicationEvent = {
  id: number;
  correctionId: number;
  kind: PublicationEventKind;
  revision: number;
  createdAt: string;
};

export type CorrectionRevision = {
  id: number;
  correctionId: number;
  revision: number;
  title: string;
  body: string;
  sourceNote: string;
  createdAt: string;
};
