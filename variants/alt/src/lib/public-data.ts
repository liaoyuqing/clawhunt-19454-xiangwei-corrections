import { unstable_cache } from 'next/cache';
import { findPublicCorrection, listPublicCorrections } from './core.mjs';
import { getDb } from './db';
import type { PublicCorrection } from './types';

// 另一套缓存策略：公开列表与公开详情共用一个失效 tag，写操作后整体失效。
export const PUBLIC_DATA_TAG = 'public-corrections';

export const getPublicList = unstable_cache(
  async (): Promise<PublicCorrection[]> => listPublicCorrections(getDb()) as PublicCorrection[],
  ['alt-public-corrections-list'],
  { tags: [PUBLIC_DATA_TAG] }
);

const detailLoaders = new Map<string, () => Promise<PublicCorrection | null>>();

export function getPublicDetail(slug: string): Promise<PublicCorrection | null> {
  let loader = detailLoaders.get(slug);
  if (!loader) {
    loader = unstable_cache(
      async (): Promise<PublicCorrection | null> => findPublicCorrection(getDb(), slug) as PublicCorrection | null,
      ['alt-public-correction-detail', slug],
      { tags: [PUBLIC_DATA_TAG] }
    );
    detailLoaders.set(slug, loader);
  }
  return loader();
}
