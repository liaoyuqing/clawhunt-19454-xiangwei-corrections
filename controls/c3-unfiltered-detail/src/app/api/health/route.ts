import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: 'xiangwei-corrections',
    runId: process.env.XIANGWEI_RUN_ID ?? null,
    time: new Date().toISOString()
  });
}
