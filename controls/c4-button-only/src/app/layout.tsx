import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: { default: '巷尾更正台', template: '%s · 巷尾更正台' },
  description: '巷尾晚报（虚构）的公开更正栏与编辑编发台。'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <header className="site-header">
          <p className="site-title"><Link href="/corrections">巷尾更正台</Link></p>
          <p className="meta">巷尾晚报（虚构）· 合成数据</p>
        </header>
        {children}
        <footer className="site-footer">本工程为原创虚构场景，全部报道、人物、机构与数据均为合成内容。</footer>
      </body>
    </html>
  );
}
