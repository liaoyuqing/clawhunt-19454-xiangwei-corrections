import Link from 'next/link';

export default function NotFound() {
  return (
    <main>
      <h1>未找到该页面</h1>
      <p>这条更正可能尚未刊出，或已经撤回。</p>
      <p><Link href="/corrections">返回更正栏</Link></p>
    </main>
  );
}
