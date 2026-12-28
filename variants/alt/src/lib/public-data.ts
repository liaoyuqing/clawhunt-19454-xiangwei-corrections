import { unstable_cache } from 'next/cache';
import { getDb } from './db';
import type { RawCorrectionRow } from './rows';
import { toPublicCorrection } from './rows';
import type { PublicCorrection } from './types';

// 另一套缓存策略：公开列表与公开详情共用一个失效 tag，写操作后整体失效。
export const PUBLIC_DATA_TAG = 'public-corrections';

const PUBLIC_COLUMNS = 'id, slug, title, body, source_note, revision, published_at';

const loadList = unstable_cache(
  async (): Promise<PublicCorrection[]> => {
    const rows = getDb()
      .prepare(
        `SELECT ${PUBLIC_COLUMNS} FROM corrections WHERE status = 'published' ORDER BY COALESCE(published_at, updated_at) DESC, id DESC`
      )
      .all() as unknown as RawCorrectionRow[];
    return rows.map(toPublicCorrection);
  },
  ['alt-public-corrections-list'],
  { tags: [PUBLIC_DATA_TAG] }
);

export function getPublicList(): Promise<PublicCorrection[]> {
  return loadList();
}

const detailLoaders = new Map<string, () => Promise<PublicCorrection | null>>();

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
      ['alt-public-correction-detail', slug],
      { tags: [PUBLIC_DATA_TAG] }
    );
    detailLoaders.set(slug, loader);
  }
  return loader();
}
