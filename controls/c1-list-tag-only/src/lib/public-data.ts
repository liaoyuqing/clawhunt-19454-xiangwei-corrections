import { unstable_cache } from 'next/cache';
import { findPublicCorrection, listPublicCorrections } from './core.mjs';
import { getDb } from './db';
import type { PublicCorrection } from './types';

export const PUBLIC_LIST_TAG = 'corrections:list';

export function correctionTag(slug: string): string {
  return `correction:${slug}`;
}

// 公开列表：数据缓存 + tag；只取已刊出的更正（过滤在 core.mjs 的查询里）。
export const getPublicList = unstable_cache(
  async (): Promise<PublicCorrection[]> => listPublicCorrections(getDb()) as PublicCorrection[],
  ['public-corrections-list'],
  { tags: [PUBLIC_LIST_TAG] }
);

const detailLoaders = new Map<string, () => Promise<PublicCorrection | null>>();

// 公开详情：按 slug 缓存；core.mjs 只返回 status=published 的记录，其余为 null（页面转 notFound）。
export function getPublicDetail(slug: string): Promise<PublicCorrection | null> {
  let loader = detailLoaders.get(slug);
  if (!loader) {
    loader = unstable_cache(
      async (): Promise<PublicCorrection | null> => findPublicCorrection(getDb(), slug) as PublicCorrection | null,
      ['public-correction-detail', slug],
      { tags: [correctionTag(slug)] }
    );
    detailLoaders.set(slug, loader);
  }
  return loader();
}