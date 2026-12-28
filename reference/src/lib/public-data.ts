import { unstable_cache } from 'next/cache';
import { getDb } from './db';
import type { RawCorrectionRow } from './rows';
import { toPublicCorrection } from './rows';
import type { PublicCorrection } from './types';

export const PUBLIC_LIST_TAG = 'corrections:list';

export function correctionTag(slug: string): string {
  return `correction:${slug}`;
}

const PUBLIC_COLUMNS = 'id, slug, title, body, source_note, revision, published_at';

// 公开列表：数据缓存 + tag。只取已刊出的更正。
export const getPublicList = unstable_cache(
  async (): Promise<PublicCorrection[]> => {
    const rows = getDb()
      .prepare(
        `SELECT ${PUBLIC_COLUMNS} FROM corrections WHERE status = 'published' ORDER BY COALESCE(published_at, updated_at) DESC, id DESC`
      )
      .all() as unknown as RawCorrectionRow[];
    return rows.map(toPublicCorrection);
  },
  ['public-corrections-list'],
  { tags: [PUBLIC_LIST_TAG] }
);

const detailLoaders = new Map<string, () => Promise<PublicCorrection | null>>();

// 公开详情：按 slug 缓存，只返回 status=published 的记录；其余一律 null（页面转 notFound）。
export function getPublicDetail(slug: string): Promise<PublicCorrection | null> {
  let loader = detailLoaders.get(slug);
  if (!loader) {
    loader = unstable_cache(
      async (): Promise<PublicCorrection | null> => {
        const row = getDb()
          .prepare(`SELECT ${PUBLIC_COLUMNS} FROM corrections WHERE slug = ? AND status = 'published'`)
          .get(slug) as unknown as RawCorrectionRow | undefined;
        return row ? toPublicCorrection(row) : null;
      },
      ['public-correction-detail', slug],
      { tags: [correctionTag(slug)] }
    );
    detailLoaders.set(slug, loader);
  }
  return loader();
}
