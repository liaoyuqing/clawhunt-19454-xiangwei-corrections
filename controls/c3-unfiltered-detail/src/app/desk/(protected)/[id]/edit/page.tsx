import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { retractCorrection, revisePublished, saveDraft } from '@/actions/corrections';
import { PublishForm } from '@/components/PublishForm';
import { getDeskCorrection, listEventsFor, listRevisionsFor } from '@/lib/desk-data';
import { isEditorSignedIn } from '@/lib/session';
import type { CorrectionStatus, PublicationEventKind } from '@/lib/types';

export const dynamic = 'force-dynamic';

const STATUS_LABEL: Record<CorrectionStatus, string> = {
  draft: '草稿',
  published: '已刊出',
  retracted: '已撤回'
};

const EVENT_LABEL: Record<PublicationEventKind, string> = {
  published: '发布',
  revised: '修订',
  retracted: '撤回'
};

const ERROR_MESSAGES: Record<string, string> = {
  TITLE_REQUIRED: '标题不能为空。',
  TITLE_TOO_LONG: '标题不能超过 120 字。',
  BODY_REQUIRED: '正文不能为空。',
  BODY_TOO_LONG: '正文不能超过 5000 字。',
  SOURCE_NOTE_REQUIRED: '来源备注不能为空：请写明更正依据。',
  SOURCE_NOTE_TOO_LONG: '来源备注不能超过 300 字。',
  SLUG_INVALID: '链接标识只能由小写字母、数字和连字符组成。',
  SLUG_TAKEN: '这个链接标识已被占用，请换一个。',
  STALE_REVISION: '内容已被修改或状态已变化，请刷新后重试。',
  NOT_FOUND: '找不到这篇更正。',
  INVALID_STATUS: '只有草稿可以发布，或当前状态不允许该操作。',
  SAVE_FAILED: '保存失败：数据库暂时不可用，请稍后重试。'
};

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
};

export default async function EditCorrectionPage({ params, searchParams }: Props) {
  if (!(await isEditorSignedIn())) redirect('/desk/login');
  const { id: idParam } = await params;
  const sp = await searchParams;
  const id = Number.parseInt(idParam, 10);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const record = getDeskCorrection(id);
  if (!record) notFound();
  const revisions = listRevisionsFor(id);
  const events = listEventsFor(id);
  const errorMessage = sp.error ? (ERROR_MESSAGES[sp.error] ?? `操作未完成（${sp.error}）。`) : null;
  const savedMessage =
    sp.saved === 'created'
      ? '草稿已创建。'
      : sp.saved === 'draft'
        ? '草稿已保存。'
        : sp.saved === 'revision'
          ? '修订已保存。'
          : null;

  return (
    <section>
      <p><Link href="/desk">← 返回编发台</Link></p>
      <h1>编辑更正 · {record.slug}</h1>
      <p data-testid="edit-status" className="meta">
        当前状态：{STATUS_LABEL[record.status]} · 第 {record.revision} 次修订
      </p>
      {savedMessage ? <p role="status" className="notice" data-testid="saved-message">{savedMessage}</p> : null}
      {errorMessage ? <p role="alert" className="alert" data-testid="form-error">{errorMessage}</p> : null}

      {record.status === 'draft' ? (
        <>
          <form data-testid="edit-form" action={saveDraft} className="panel">
            <h2>草稿正文</h2>
            <input type="hidden" name="correctionId" value={record.id} />
            <input type="hidden" name="expectedRevision" value={record.revision} />
            <label htmlFor="edit-title">标题</label>
            <input id="edit-title" name="title" type="text" defaultValue={record.title} />
            <label htmlFor="edit-body">正文</label>
            <textarea id="edit-body" name="body" rows={8} defaultValue={record.body} />
            <label htmlFor="edit-source-note">来源备注</label>
            <input id="edit-source-note" name="sourceNote" type="text" defaultValue={record.sourceNote} />
            <button type="submit">保存草稿</button>
          </form>
          <PublishForm correctionId={record.id} expectedRevision={record.revision} defaultSourceNote={record.sourceNote} />
        </>
      ) : null}

      {record.status === 'published' ? (
        <>
          <form data-testid="revise-form" action={revisePublished} className="panel">
            <h2>修订已刊稿</h2>
            <input type="hidden" name="correctionId" value={record.id} />
            <input type="hidden" name="expectedRevision" value={record.revision} />
            <label htmlFor="revise-title">标题</label>
            <input id="revise-title" name="title" type="text" defaultValue={record.title} />
            <label htmlFor="revise-body">正文</label>
            <textarea id="revise-body" name="body" rows={8} defaultValue={record.body} />
            <label htmlFor="revise-source-note">来源备注</label>
            <input id="revise-source-note" name="sourceNote" type="text" defaultValue={record.sourceNote} />
            <button type="submit">保存修订</button>
          </form>
          <form data-testid="retract-form" action={retractCorrection} className="panel">
            <h2>撤回</h2>
            <p className="hint">撤回后读者端立即不可见；本条保留编辑台记录。</p>
            <input type="hidden" name="correctionId" value={record.id} />
            <input type="hidden" name="expectedRevision" value={record.revision} />
            <button type="submit">撤回更正</button>
          </form>
        </>
      ) : null}

      {record.status === 'retracted' ? (
        <p className="hint">本条更正已撤回：公开页不可见，如需重新发布请新建更正。</p>
      ) : null}

      <p><Link href={`/desk/preview/${record.id}`}>编辑预览</Link></p>
      <h2>修订记录</h2>
      <ol data-testid="revision-history">
        {revisions.map((r) => (
          <li key={r.revision}>第 {r.revision} 次修订 · {r.createdAt}</li>
        ))}
      </ol>
      <h2>发布事件</h2>
      <ol data-testid="event-history">
        {events.map((e) => (
          <li key={e.id}>{EVENT_LABEL[e.kind]} · 第 {e.revision} 次修订 · {e.createdAt}</li>
        ))}
      </ol>
    </section>
  );
}