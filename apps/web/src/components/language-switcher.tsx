'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { Locale } from '../lib/i18n';
import { useLanguage } from './language-provider';

const OPTIONS: ReadonlyArray<{ code: Locale; short: string; nativeName: string }> = [
  { code: 'en', short: 'EN', nativeName: 'English' },
  { code: 'vi', short: 'VI', nativeName: 'Tiếng Việt' },
];

export function LanguageSwitcher({ className = '' }: { className?: string }) {
  const { locale, setLocale, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`tw:relative tw:inline-flex tw:z-50 ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(prev => !prev)}
        aria-label={t('language.label')}
        title={t('language.label')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        className={`tw:w-9 tw:h-9 tw:rounded-xl tw:border tw:flex tw:items-center tw:justify-center tw:shadow-2xs tw:transition-all tw:cursor-pointer tw:focus-visible:outline-2 tw:focus-visible:outline-blue-600 ${
          open
            ? 'tw:bg-blue-50 tw:border-blue-200 tw:text-blue-600'
            : 'tw:border-slate-200 tw:bg-white tw:text-slate-600 tw:hover:text-slate-900 tw:hover:bg-slate-50'
        }`}
      >
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="10" />
          <line x1="2" y1="12" x2="22" y2="12" />
          <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
        </svg>
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={t('language.label')}
          className="tw:absolute tw:top-full tw:right-0 tw:mt-2 tw:w-44 tw:rounded-xl tw:border tw:border-slate-200/90 tw:bg-white tw:p-1.5 tw:shadow-xl tw:z-50"
        >
          {OPTIONS.map(option => {
            const active = locale === option.code;
            return (
              <button
                key={option.code}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setLocale(option.code);
                  setOpen(false);
                }}
                className={`tw:w-full tw:flex tw:items-center tw:justify-between tw:gap-2 tw:rounded-lg tw:px-2.5 tw:py-2 tw:text-xs tw:font-medium tw:transition-colors tw:cursor-pointer tw:border-0 tw:text-left ${
                  active
                    ? 'tw:bg-blue-50 tw:text-blue-700 tw:font-semibold'
                    : 'tw:bg-transparent tw:text-slate-700 tw:hover:bg-slate-50 tw:hover:text-slate-900'
                }`}
              >
                <span className="tw:flex tw:items-center tw:gap-2">
                  <span
                    className={`tw:inline-flex tw:w-6 tw:justify-center tw:rounded tw:py-0.5 tw:text-[10px] tw:font-bold tw:tracking-wide ${
                      active
                        ? 'tw:bg-blue-100 tw:text-blue-700'
                        : 'tw:bg-slate-100 tw:text-slate-500'
                    }`}
                  >
                    {option.short}
                  </span>
                  <span>{option.nativeName}</span>
                </span>
                {active && (
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
