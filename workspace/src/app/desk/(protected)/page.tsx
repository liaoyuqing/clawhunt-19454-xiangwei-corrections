import Link from 'next/link';
import { getDeskCorrectionBySlug, listDeskCorrections } from '@/lib/desk-data';
import type { CorrectionStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';

const STATUS_LABEL: Record<CorrectionStatus, string> = {
  draft: '草稿',
  published: '已刊出',
  retracted: '已撤回'
};

type Props = { searchParams: Promise<{ published?: string; retracted?: string; error?: string }> };

export default async function DeskPage({ searchParams }: Props) {
  const sp = await searchParams;
  const rows = listDeskCorrections();
  const published = typeof sp.published === 'string' ? getDeskCorrectionBySlug(sp.published) : null;
  const retracted = typeof sp.retracted === 'string' ? getDeskCorrectionBySlug(sp.retracted) : null;

  return (
    <section>
      <h1>更正编发台</h1>
      {published ? (
        <p role="status" className="notice" data-testid="publish-confirmation">
          已发布：《{published.title}》（{published.slug}）已刊出，读者端显示最新版本。
        </p>
      ) : null}
      {retracted ? (
        <p role="status" className="notice" data-testid="retract-confirmation">
          已撤回：{retracted.slug} 不再对读者显示。
        </p>
      ) : null}
      {sp.error ? <p role="alert" className="alert">操作未完成（{sp.error}）。</p> : null}
      <p><Link href="/desk/new">＋ 新建更正草稿</Link></p>
      <table data-testid="desk-list">
        <thead>
          <tr><th>标题</th><th>状态</th><th>修订</th><th>操作</th></tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} data-slug={row.slug}>
              <td>{row.title}<br /><span className="meta">{row.slug}</span></td>
              <td className={`status-${row.status}`}>{STATUS_LABEL[row.status]}</td>
              <td>第 {row.revision} 次</td>
              <td>
                <Link href={`/desk/${row.id}/edit`}>编辑</Link>
                {' · '}
                <Link href={`/desk/preview/${row.id}`}>预览</Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
