'use client';

import { useFormStatus } from 'react-dom';

export function PublishButton({ formId }: { formId: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" form={formId} data-testid="publish-submit" disabled={pending}>
      {pending ? '正在发布…' : '发布更正'}
    </button>
  );
}
