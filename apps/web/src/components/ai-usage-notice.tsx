'use client';

import { useLanguage } from './language-provider';

export function AiUsageNotice({ audience }: { audience: 'customer' | 'staff' }) {
  const { t } = useLanguage();
  return <p role="note" className="tw:shrink-0 tw:border-t tw:border-amber-200/80 tw:bg-amber-50 tw:px-4 tw:py-2 tw:text-xs tw:leading-5 tw:text-amber-900">
    {audience === 'customer' ? t('ai.noticeCustomer') : t('ai.noticeStaff')}
  </p>;
}
