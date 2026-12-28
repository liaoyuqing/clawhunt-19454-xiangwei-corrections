'use client';

import { useActionState } from 'react';
import { publishCorrection } from '@/actions/corrections';
import { initialPublishState } from '@/lib/action-state';
import { PublishButton } from './PublishButton';

type Props = {
  correctionId: number;
  expectedRevision: number;
  defaultSourceNote: string;
};

export function PublishForm({ correctionId, expectedRevision, defaultSourceNote }: Props) {
  const [state, formAction] = useActionState(publishCorrection, initialPublishState);
  return (
    <section className="panel">
      <h2>发布</h2>
      <p className="hint">发布后读者端立即显示本条更正；来源备注为必填项。</p>
      <form id="publish-form" data-testid="publish-form" action={formAction}>
        <input type="hidden" name="correctionId" value={correctionId} />
        <input type="hidden" name="expectedRevision" value={expectedRevision} />
        <label htmlFor="publish-source-note">来源备注（发布前可补充）</label>
        <input id="publish-source-note" name="sourceNote" type="text" defaultValue={defaultSourceNote} />
        {state.error ? (
          <p role="alert" data-testid="publish-error" data-code={state.code ?? 'UNKNOWN'}>
            {state.error}
          </p>
        ) : null}
      </form>
      <PublishButton formId="publish-form" />
    </section>
  );
}
