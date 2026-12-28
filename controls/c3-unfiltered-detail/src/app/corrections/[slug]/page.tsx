import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getPublicDetail } from '@/lib/public-data';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const record = await getPublicDetail(slug);
  if (!record) return { title: '未找到更正' };
  return { title: record.title };
}

export default async function CorrectionDetailPage({ params }: Props) {
  const { slug } = await params;
  const record = await getPublicDetail(slug);
  if (!record) notFound();
  return (
    <main>
      <p><Link href="/corrections">← 返回更正栏</Link></p>
      <article data-testid="correction-detail">
        <h1>{record.title}</h1>
        <p className="meta" data-testid="publish-state">
          {record.publishedAt ? `已刊出 · 第 ${record.revision} 次修订` : '未刊草稿'}
        </p>
        <p className="meta" data-testid="correction-source">{record.sourceNote}</p>
        <div data-testid="correction-body" style={{ whiteSpace: 'pre-wrap' }}>{record.body}</div>
      </article>
    </main>
  );
}
