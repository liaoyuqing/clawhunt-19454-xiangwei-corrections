'use client';

import { useFormStatus } from 'react-dom';

// 必须渲染在 <form> 内部，useFormStatus 才能读到所属表单的提交状态。
export function PublishButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" data-testid="publish-submit" disabled={pending}>
      {pending ? '正在发布…' : '发布更正'}
    </button>
  );
}
