import Link from 'next/link';
import { getPublicList } from '@/lib/public-data';

export const dynamic = 'force-dynamic';

export default async function CorrectionsPage() {
  const items = await getPublicList();
  return (
    <main>
      <h1>公开更正栏</h1>
      <p className="meta">巷尾晚报对已刊报道的更正与说明。</p>
      <ul className="correction-list" data-testid="correction-list">
        {items.map((item) => (
          <li key={item.id} data-slug={item.slug}>
            <Link href={`/corrections/${item.slug}`}>{item.title}</Link>
            <p className="meta">{item.sourceNote}</p>
          </li>
        ))}
      </ul>
      {items.length === 0 ? <p data-testid="correction-empty">暂无更正</p> : null}
    </main>
  );
}
