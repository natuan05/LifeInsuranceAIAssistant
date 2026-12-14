'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { AuthError } from '@/lib/auth-api';
import { realtimeEvent } from '@/lib/realtime';
import { useLanguage } from './language-provider';

export function useCooldown(until?: number) {
  const [elapsed, setElapsed] = useState<number>();
  useEffect(() => {
    if (!until) return;
    const timer = setTimeout(() => setElapsed(until), Math.max(0, until - Date.now()));
    return () => clearTimeout(timer);
  }, [until]);
  return until !== undefined && elapsed !== until;
}

type ReadOptions = { unavailable?: string; failure?: (status?: number, stale?: boolean) => string; eventName?: string; loginPath?: string };
export function useAuthorizedRead<T>(key: string, read: (signal: AbortSignal) => Promise<T>, realtime = true, options: ReadOptions = {}) {
  const { t } = useLanguage();
  const tRef = useRef(t);
  useEffect(() => { tRef.current = t; }, [t]);
  const optionsRef = useRef(options);
  useEffect(() => { optionsRef.current = options; });
  const router = useRouter();
  const [revision, setRevision] = useState(0);
  const request = useRef<AbortController | null>(null);
  const [state, setState] = useState<{ key: string; revision: number; data?: T; error?: string; status?: number; retryAt?: number }>({ key: '', revision: -1 });
  const current = state.key === key ? state : undefined;
  const retryDisabled = useCooldown(current?.retryAt);
  useEffect(() => {
    if (!realtime) return;
    const refresh = () => { if (!retryDisabled) setRevision(value => value + 1); };
    window.addEventListener(realtimeEvent, refresh);
    if (options.eventName) window.addEventListener(options.eventName, refresh);
    return () => { window.removeEventListener(realtimeEvent, refresh); if (options.eventName) window.removeEventListener(options.eventName, refresh); };
  }, [realtime, retryDisabled, options.eventName]);
  useEffect(() => {
    const controller = new AbortController(); request.current = controller;
    void read(AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])).then(data => {
      if (!controller.signal.aborted) setState({ key, revision, data });
    }).catch(error => {
      if (controller.signal.aborted) return;
      const opts = optionsRef.current;
      const translate = tRef.current;
      const status = error instanceof AuthError ? error.status : undefined;
      if (status === 401) router.replace(opts.loginPath ?? '/staff/login');
      const denied = status !== undefined && [401, 403, 404].includes(status);
      setState(previous => {
        const data = !denied && previous.key === key ? previous.data : undefined;
        return { key, revision, data, status, retryAt: status === 429 ? Date.now() + (error.retryAfter ?? 30) * 1000 : undefined,
          error: denied ? opts.unavailable ?? translate('errors.readUnavailable')
            : opts.failure ? opts.failure(status, !!data)
              : data ? translate('errors.readStale')
                : translate('errors.readFailed') };
      });
    });
    return () => controller.abort();
    // The key covers resource inputs; callbacks/options must not restart the request on render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, revision, router]);
  const settled = current?.revision === revision;
  return { data: current?.data, error: settled ? current?.error : undefined, status: settled ? current?.status : undefined,
    loading: !current?.data && !settled, refreshing: !!current?.data && !settled, retryDisabled,
    retry: () => { if (!retryDisabled) setRevision(value => value + 1); },
    revoke: (status: number) => {
      request.current?.abort();
      setState({ key, revision, status, error: optionsRef.current.unavailable ?? tRef.current('errors.readUnavailable') });
      if (status === 401) router.replace(optionsRef.current.loginPath ?? '/staff/login');
    } };
}
