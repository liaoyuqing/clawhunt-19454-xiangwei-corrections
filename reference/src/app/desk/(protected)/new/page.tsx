import Link from 'next/link';
import { createDraft } from '@/actions/corrections';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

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

type Props = { searchParams: Promise<{ error?: string }> };

export default async function NewCorrectionPage({ searchParams }: Props) {
  const sp = await searchParams;
  // 确保空库时已写入种子数据。
  getDb();
  const errorMessage = sp.error ? (ERROR_MESSAGES[sp.error] ?? `操作未完成（${sp.error}）。`) : null;
  return (
    <section>
      <p><Link href="/desk">← 返回编发台</Link></p>
      <h1>新建更正草稿</h1>
      {errorMessage ? <p role="alert" className="alert" data-testid="form-error">{errorMessage}</p> : null}
      <form data-testid="create-form" action={createDraft} className="panel">
        <label htmlFor="create-slug">链接标识（可选，小写字母/数字/连字符）</label>
        <input id="create-slug" name="slug" type="text" autoComplete="off" />
        <label htmlFor="create-title">标题</label>
        <input id="create-title" name="title" type="text" required />
        <label htmlFor="create-body">正文</label>
        <textarea id="create-body" name="body" rows={8} required />
        <label htmlFor="create-source-note">来源备注</label>
        <input id="create-source-note" name="sourceNote" type="text" required />
        <button type="submit">创建草稿</button>
      </form>
    </section>
  );
}