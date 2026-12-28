import Link from 'next/link';
import { redirect } from 'next/navigation';
import { isEditorSignedIn } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function ProtectedDeskLayout({ children }: { children: React.ReactNode }) {
  if (!(await isEditorSignedIn())) redirect('/desk/login');
  return (
    <main>
      <nav className="desk-nav">
        <Link href="/desk">更正编发台</Link>
        {' · '}
        <Link href="/desk/new">新建更正</Link>
        {' · '}
        <Link href="/corrections">查看公开栏</Link>
        <form method="post" action="/api/desk/logout" style={{ display: 'inline' }}>
          <button type="submit" style={{ marginTop: 0, marginLeft: '0.75rem', padding: '0.15rem 0.6rem', fontSize: '0.85rem' }}>退出值班</button>
        </form>
      </nav>
      {children}
    </main>
  );
}
