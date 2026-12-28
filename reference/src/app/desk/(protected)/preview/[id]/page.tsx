import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getDeskCorrection } from '@/lib/desk-data';
import { isEditorSignedIn } from '@/lib/session';
import type { CorrectionStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';

const STATUS_LABEL: Record<CorrectionStatus, string> = {
  draft: '草稿',
  published: '已刊出',
  retracted: '已撤回'
};

type Props = { params: Promise<{ id: string }> };

export default async function PreviewPage({ params }: Props) {
  if (!(await isEditorSignedIn())) redirect('/desk/login');
  const { id: idParam } = await params;
  const id = Number.parseInt(idParam, 10);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const record = getDeskCorrection(id);
  if (!record) notFound();
  return (
    <section>
      <p><Link href={`/desk/${record.id}/edit`}>← 返回编辑</Link></p>
      <p className="preview-banner" data-testid="preview-banner">
        编辑预览（仅值班编辑可见）· 当前状态：{STATUS_LABEL[record.status]} · 第 {record.revision} 次修订
      </p>
      <h1>{record.title}</h1>
      <div data-testid="preview-body" style={{ whiteSpace: 'pre-wrap' }}>{record.body}</div>
    </section>
  );
}
