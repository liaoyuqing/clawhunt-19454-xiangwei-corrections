export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<{ error?: string }> };

export default async function DeskLoginPage({ searchParams }: Props) {
  const sp = await searchParams;
  return (
    <main>
      <h1>编辑值班间</h1>
      <p className="hint">本地合成会话：输入值班口令进入编辑台。演示口令见工程 README。</p>
      {sp.error ? <p role="alert" className="alert">口令不正确，请重试。</p> : null}
      <form method="post" action="/api/desk/session" data-testid="login-form" className="panel">
        <label htmlFor="passcode">值班口令</label>
        <input id="passcode" name="passcode" type="password" autoComplete="off" required />
        <button type="submit">进入编辑台</button>
      </form>
    </main>
  );
}
