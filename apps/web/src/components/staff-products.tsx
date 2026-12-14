'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { listProducts, readProduct, readProductDocuments, productDocumentAccess, type ProductDocument, type ProductDocuments } from '@/lib/product-api';
import { realtimeEvent } from '@/lib/realtime';
import { SignedPdfPreview } from './signed-pdf-preview';
import { useAuthorizedRead } from './use-authorized-read';
import { useSearchInput } from './use-search-input';
import { useLanguage } from './language-provider';
import { formatProductSummary, type TranslateFn } from '@/lib/i18n';

const button = 'tw:inline-flex tw:cursor-pointer tw:items-center tw:justify-center tw:gap-2 tw:rounded-xl tw:border tw:border-slate-200 tw:bg-white tw:px-3 tw:py-1.5 tw:text-xs tw:font-semibold tw:text-slate-700 tw:shadow-2xs tw:hover:bg-slate-50 tw:focus-visible:outline-2 tw:focus-visible:outline-blue-600 tw:disabled:cursor-not-allowed tw:disabled:opacity-40 tw:transition-colors';
function productReadOptions(t: TranslateFn) {
  return {
    unavailable: t('products.unavailable'),
    failure: (status?: number, stale?: boolean) => status === 429
      ? t('products.rateLimited')
      : stale
        ? t('errors.readStaleProducts')
        : t('errors.readFailed'),
  };
}

function PanelIcon({ expand = false }: { expand?: boolean }) {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /><path d={expand ? 'm13 9 3 3-3 3' : 'm16 9-3 3 3 3'} /></svg>;
}

function ReadNotice({ loading, refreshing, error, retry, retryDisabled, action }: {
  loading: boolean; refreshing: boolean; error?: string; retry: () => void; retryDisabled: boolean; action?: string;
}) {
  const { t } = useLanguage();
  if (loading) {
    return (
      <div role="status" className="tw:py-12 tw:text-center tw:text-xs tw:text-slate-500">
        <div className="tw:inline-block tw:w-4 tw:h-4 tw:border-2 tw:border-blue-600 tw:border-t-transparent tw:rounded-full tw:animate-spin tw:mb-2"/>
        <p>{t('products.loadingProducts')}</p>
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className="tw:p-5 tw:text-xs tw:text-red-700 tw:bg-red-50/80 tw:m-4 tw:rounded-2xl tw:border tw:border-red-200">
        <p className="tw:font-medium">{error}</p>
        <button type="button" className={`${button} tw:mt-3`} disabled={retryDisabled} onClick={retry}>{action ?? t('common.tryAgain')}</button>
      </div>
    );
  }
  return refreshing ? <span role="status" className="tw:sr-only">{t('products.updatingProducts')}</span> : null;
}

type LoadedDocuments = ProductDocuments & { pages: number };
function ProductDocuments({ productId, productCode, csrfToken, blocked }: { productId: string; productCode: string; csrfToken: string; blocked: boolean }) {
  const { t } = useLanguage();
  const snapshot = useRef<LoadedDocuments | null>(null), operation = useRef<'refresh' | 'more'>('refresh');
  const [selected, setSelected] = useState<ProductDocument | null>(null);
  const initialized = useRef(false);
  const state = useAuthorizedRead(productId, async signal => {
    const previous = snapshot.current, more = operation.current === 'more'; operation.current = 'refresh';
    let value: LoadedDocuments;
    if (more && previous?.pageInfo.nextCursor) {
      const page = await readProductDocuments(productId, previous.pageInfo.nextCursor, signal); signal.throwIfAborted();
      const items = new Map(previous.items.map(doc => [doc.documentId, doc])); page.items.forEach(doc => items.set(doc.documentId, doc));
      value = { items: [...items.values()], pageInfo: page.pageInfo, pages: previous.pages + 1 };
    } else {
      const items = new Map<string, ProductDocument>(); let cursor: string | null = null, pages = 0;
      let pageInfo: ProductDocuments['pageInfo'] = { hasMore: false, nextCursor: null };
      do {
        const page = await readProductDocuments(productId, cursor, signal); signal.throwIfAborted();
        page.items.forEach(doc => items.set(doc.documentId, doc)); pageInfo = page.pageInfo; cursor = pageInfo.nextCursor; pages++;
      } while (cursor && pages < (previous?.pages ?? 1));
      value = { items: [...items.values()], pageInfo, pages };
    }
    snapshot.current = value; return value;
  }, false, productReadOptions(t));
  const { retry } = state;
  const refresh = () => { operation.current = 'refresh'; state.retry(); };
  useEffect(() => {
    const revalidate = () => { operation.current = 'refresh'; retry(); };
    window.addEventListener(realtimeEvent, revalidate); return () => window.removeEventListener(realtimeEvent, revalidate);
  }, [retry]);
  useEffect(() => {
    if (initialized.current || !state.data?.items.length) return;
    let disposed = false;
    queueMicrotask(() => { if (!disposed && !initialized.current) { initialized.current = true; setSelected(state.data!.items[0]); } });
    return () => { disposed = true; };
  }, [state.data]);
  const published = selected && state.data?.items.find(doc => doc.documentId === selected.documentId);
  const current = published ? selected : null;
  const changed = published && selected && published.versionId !== selected.versionId;

  return (
    <>
      <section aria-label={t('products.productDocuments')} className="tw:min-w-0">
        <div className="tw:mb-3">
          <h3 className="tw:text-xs tw:font-bold tw:uppercase tw:tracking-wider tw:text-slate-400">
            {t('products.productDocuments')}
          </h3>
          <p className="tw:mt-1 tw:text-xs tw:text-slate-500">
            {t('products.staffDocsHint')}
          </p>
        </div>
        <ReadNotice {...state} retry={refresh} action={t('products.retryDocuments')} />
        {state.data && (
          <>
            {(state.data.items.length > 1 || state.data.pageInfo.hasMore) && (
              <div className="tw:mb-4">
                <label htmlFor="product-document" className="tw:mb-1.5 tw:block tw:text-xs tw:font-bold tw:text-slate-700">
                  {t('products.documentLabel')}
                </label>
                <select 
                  id="product-document" 
                  aria-label={t('products.documentLabel')}
                  value={published?.documentId ?? ''} 
                  disabled={blocked} 
                  onChange={event => setSelected(state.data!.items.find(doc => doc.documentId === event.target.value) ?? null)} 
                  className="tw:w-full tw:rounded-xl tw:border tw:border-slate-200 tw:bg-white tw:px-3.5 tw:py-2.5 tw:text-xs tw:text-slate-900 tw:focus:outline-hidden tw:focus:border-blue-500 tw:focus:ring-2 tw:focus:ring-blue-100 tw:transition-all">
                  <option value="" disabled>{t('products.selectDocumentPlaceholder')}</option>
                  {state.data.items.map(doc => (
                    <option key={doc.documentId} value={doc.documentId}>{doc.title} - {t('common.version', { version: doc.versionNumber })}</option>
                  ))}
                </select>
              </div>
            )}
            {!state.data.items.length && (
              <p className="tw:py-5 tw:text-xs tw:text-slate-500">{t('products.staffNoDocs')}</p>
            )}
            {state.data.pageInfo.hasMore && (
              <button 
                type="button" 
                className={`${button} tw:mt-4`} 
                disabled={blocked || state.refreshing || state.retryDisabled} 
                onClick={() => { operation.current = 'more'; state.retry(); }}>
                {t('products.loadMoreDocuments')}
              </button>
            )}
          </>
        )}
        {selected && state.data && !current && (
          <p role="status" className="tw:mt-4 tw:text-xs tw:text-amber-800">{t('products.docNoLongerAvailable')}</p>
        )}
        {changed && (
          <div role="status" className="tw:mt-3 tw:text-xs tw:text-amber-800 tw:p-3 tw:rounded-xl tw:bg-amber-50 tw:border tw:border-amber-200">
            {t('products.docVersionAvailable')}
            <button type="button" className={`${button} tw:ml-3`} disabled={blocked} onClick={() => setSelected(published)}>
              {t('products.openVersion', { version: published.versionNumber })}
            </button>
          </div>
        )}
      </section>

      {current && (
        <section aria-label={t('products.productPdfLabel')} className="tw:mt-6 tw:min-w-0 tw:overflow-hidden tw:rounded-2xl tw:border tw:border-slate-200/80 tw:bg-white tw:shadow-2xs">
          <SignedPdfPreview 
            key={`${productId}:${current.documentId}:${current.versionId}`} 
            resourceKey={`${productId}:${current.documentId}:${current.versionId}`} 
            document={current} 
            title={current.title} 
            description={t('pdf.productDocument')} 
            filename={`${productCode}-${current.documentId}-v${current.versionNumber}.pdf`} 
            compact 
            manualReload={false} 
            blocked={blocked} 
            unavailable={t('pdf.denied')}
            access={(intent, signal) => productDocumentAccess(productId, current, intent, csrfToken, signal)} 
          />
        </section>
      )}
    </>
  );
}

function ProductDetail({ id, csrfToken, blocked }: { id: string; csrfToken: string; blocked: boolean }) {
  const { t } = useLanguage();
  const state = useAuthorizedRead(id, async signal => (await readProduct(id, signal)).product, true, productReadOptions(t));
  return (
    <section aria-label={t('products.productDetailsLabel')} className="tw:min-h-0 tw:min-w-0 tw:flex-1 tw:overflow-y-auto tw:p-8 tw:bg-slate-50" aria-busy={state.loading || state.refreshing}>
      <ReadNotice {...state} />
      {state.data && (
        <div className="tw:mx-auto tw:w-full tw:max-w-4xl tw:space-y-6">
          <header className="tw:rounded-2xl tw:border tw:border-slate-200/80 tw:bg-white tw:p-6 tw:shadow-2xs">
            <div className="tw:flex tw:items-center tw:gap-2.5 tw:mb-2">
              <span className="tw:font-mono tw:text-xs tw:font-bold tw:px-2.5 tw:py-1 tw:rounded-lg tw:bg-blue-50 tw:text-blue-700 tw:border tw:border-blue-200/60">
                {state.data.productCode}
              </span>
              <span className="tw:text-xs tw:text-slate-400">{t('products.certifiedLabel')}</span>
            </div>
            <h2 className="tw:break-words tw:text-2xl tw:font-bold tw:text-slate-900 tw:leading-snug">
              {state.data.name}
            </h2>
            <p className="tw:mt-3 tw:whitespace-pre-line tw:break-words tw:text-xs tw:leading-relaxed tw:text-slate-600">
              {formatProductSummary(state.data, t) ?? t('products.noDescription')}
            </p>
          </header>

          <div className="tw:rounded-2xl tw:border tw:border-slate-200/80 tw:bg-white tw:p-6 tw:shadow-2xs">
            <ProductDocuments key={id} productId={id} productCode={state.data.productCode} csrfToken={csrfToken} blocked={blocked} />
          </div>
        </div>
      )}
    </section>
  );
}

export function StaffProducts({ csrfToken, blocked = false }: { csrfToken: string; blocked?: boolean }) {
  const { t } = useLanguage();
  const search = useSearchParams(), params = useParams<{ productId?: string }>();
  const selected = params.productId, term = (search.get('search') ?? '').trim(), rawPage = search.get('page') ?? '1';
  const page = /^\d+$/.test(rawPage) && Number(rawPage) >= 1 && Number(rawPage) <= 100000 ? Number(rawPage) : 1;
  const [collapsed, setCollapsed] = useState(false); const searchInput = useSearchInput(term), { input } = searchInput;
  const state = useAuthorizedRead(JSON.stringify([term, page]), signal => listProducts(term, page, signal), true, productReadOptions(t));

  function url(id = selected, nextPage = page, nextTerm = term) {
    const query = new URLSearchParams(); if (nextTerm) query.set('search', nextTerm); if (nextPage > 1) query.set('page', String(nextPage));
    return `/staff/products${id ? '/' + encodeURIComponent(id) : ''}${query.size ? '?' + query : ''}`;
  }
  const resultsUrl = url('');

  function filter(nextPage: number, nextTerm = term) {
    const target = url(selected, nextPage, nextTerm);
    if (target === window.location.pathname + window.location.search) state.retry(); else window.history.pushState(null, '', target);
  }

  useEffect(() => {
    if (state.data && page > 1 && !state.data.items.length) {
      const lastPage = Math.max(1, Math.ceil(state.data.total / state.data.pageSize));
      if (page > lastPage) window.history.replaceState(null, '', url(selected, lastPage));
    }
  }, [state.data, page, selected, term]);

  return (
    <section aria-label={t('products.title')} className="tw:flex tw:min-h-0 tw:min-w-0 tw:flex-1 tw:flex-col tw:bg-slate-50 tw:h-full">
      <header className="tw:shrink-0 tw:border-b tw:border-slate-200/80 tw:bg-white tw:px-4 tw:sm:px-6 tw:py-3.5 tw:shadow-2xs">
        <h1 className="tw:text-lg tw:font-bold tw:text-slate-900">{t('products.title')}</h1>
        <p className="tw:mt-0.5 tw:text-xs tw:text-slate-500">
          {t('products.staffSubtitle')}
        </p>
      </header>

      <div className="tw:flex tw:min-h-0 tw:min-w-0 tw:flex-1 tw:max-[1000px]:flex-col tw:overflow-hidden">
        {collapsed && (
          <div className="tw:flex tw:w-12 tw:shrink-0 tw:justify-center tw:border-r tw:border-slate-200/80 tw:bg-white tw:pt-4 tw:max-[1000px]:hidden">
            <button 
              id="expand-products" 
              type="button" 
              aria-label={t('products.expandResults')} 
              aria-controls="product-results" 
              aria-expanded={false} 
              className="tw:inline-flex tw:h-8 tw:w-8 tw:shrink-0 tw:cursor-pointer tw:items-center tw:justify-center tw:rounded-lg tw:border tw:border-slate-200 tw:bg-white tw:text-slate-500 tw:hover:text-slate-800 tw:hover:bg-slate-50 tw:shadow-2xs tw:focus-visible:outline-2 tw:focus-visible:outline-blue-600 tw:transition-all" 
              onClick={() => { setCollapsed(false); requestAnimationFrame(() => input.current?.focus()); }}>
              <PanelIcon expand />
            </button>
          </div>
        )}

        <aside 
          id="product-results" 
          aria-label={t('products.resultsAria')} 
          className={`tw:flex tw:w-[340px] tw:shrink-0 tw:flex-col tw:overflow-y-auto tw:border-r tw:border-slate-200/80 tw:bg-white tw:max-[1000px]:w-full ${collapsed ? 'tw:min-[1001px]:hidden' : ''} ${selected ? 'tw:max-[1000px]:hidden' : ''}`}>
          
          <form 
            role="search" 
            aria-label={t('products.searchProducts')} 
            className="tw:shrink-0 tw:px-4 tw:py-3 tw:border-b tw:border-slate-100 tw:space-y-2" 
            onSubmit={event => { event.preventDefault(); if (state.retryDisabled) return; searchInput.onSubmit(); filter(1, String(new FormData(event.currentTarget).get('search') ?? '').trim()); }}>
            <div className="tw:flex tw:items-center tw:justify-between tw:gap-2">
              <label htmlFor="product-search" className="tw:text-xs tw:font-bold tw:text-slate-700 tw:leading-none tw:m-0">{t('products.searchProducts')}</label>
              <button 
                type="button" 
                aria-label={t('products.collapseResults')} 
                aria-controls="product-results" 
                aria-expanded={!collapsed} 
                className="tw:inline-flex tw:h-6 tw:w-6 tw:shrink-0 tw:cursor-pointer tw:items-center tw:justify-center tw:rounded-md tw:border tw:border-slate-200 tw:bg-white tw:text-slate-400 tw:hover:text-slate-700 tw:hover:bg-slate-50 tw:shadow-2xs tw:focus-visible:outline-2 tw:focus-visible:outline-blue-600 tw:max-[1000px]:hidden tw:transition-all" 
                onClick={() => { setCollapsed(true); requestAnimationFrame(() => document.getElementById('expand-products')?.focus()); }}>
                <PanelIcon />
              </button>
            </div>
            
            <div className="tw:relative">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="tw:absolute tw:left-2.5 tw:top-1/2 tw:-translate-y-1/2 tw:text-slate-400 tw:pointer-events-none">
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              <input 
                ref={input} 
                id="product-search" 
                name="search" 
                type="search" 
                defaultValue={term} 
                onInput={searchInput.onInput}
                maxLength={100} 
                placeholder={t('products.staffSearchPlaceholder')} 
                className="tw:box-border tw:h-8 tw:w-full tw:pl-8 tw:pr-2.5 tw:rounded-lg tw:border tw:border-slate-200 tw:bg-slate-50/50 tw:font-[inherit] tw:text-xs tw:text-slate-900 tw:placeholder:text-slate-400 tw:focus:bg-white tw:focus:outline-hidden tw:focus:border-blue-500 tw:focus:ring-2 tw:focus:ring-blue-100 tw:transition-all" 
              />
            </div>
          </form>

          <div aria-busy={state.loading || state.refreshing} className="tw:min-h-0 tw:flex-1">
            <ReadNotice {...state} />
            {state.data && (
              <>
                <div aria-live="polite" className="tw:px-4 tw:py-2 tw:text-[11px] tw:font-bold tw:uppercase tw:tracking-wider tw:text-slate-400 tw:border-b tw:border-slate-100 tw:bg-slate-50/40">
                  {t('products.countLabel', {
                    count: state.data.total,
                    unit: state.data.total === 1 ? t('products.unitSingular') : t('products.unitPlural'),
                  })}
                </div>
                
                <ul className="tw:m-0 tw:list-none tw:p-0 tw:divide-y tw:divide-slate-100">
                  {state.data.items.map(product => (
                    <li key={product.id}>
                      <Link 
                        href={url(product.id)} 
                        aria-current={selected === product.id ? 'page' : undefined} 
                        className={`tw:block tw:px-5 tw:py-4 tw:text-slate-900 tw:no-underline tw:transition-all ${
                          selected === product.id 
                            ? 'tw:bg-blue-50/90 tw:border-l-4 tw:border-l-blue-600' 
                            : 'tw:hover:bg-slate-50/80'
                        }`}>
                        <div className="tw:flex tw:items-center tw:justify-between tw:gap-2">
                          <span className="tw:font-mono tw:text-[11px] tw:font-bold tw:text-blue-700 tw:px-2 tw:py-0.5 tw:rounded-md tw:bg-blue-50">
                            {product.productCode}
                          </span>
                        </div>
                        <p className="tw:mt-1.5 tw:text-xs tw:font-bold tw:text-slate-900 tw:truncate">
                          {product.name}
                        </p>
                        {formatProductSummary(product, t) && (
                          <p className="tw:mt-1 tw:line-clamp-2 tw:text-[11px] tw:leading-relaxed tw:text-slate-500">
                            {formatProductSummary(product, t)}
                          </p>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>

                {!state.data.items.length && (
                  <div className="tw:p-8 tw:text-center tw:text-xs tw:text-slate-500">
                    {term ? t('products.staffEmptySearch') : t('products.staffEmptyNone')}
                  </div>
                )}

                <nav aria-label={t('products.paginationLabel')} className="tw:flex tw:items-center tw:justify-between tw:gap-2 tw:p-4 tw:border-t tw:border-slate-100 tw:text-xs tw:text-slate-500">
                  <button 
                    type="button" 
                    className={button} 
                    disabled={page <= 1 || state.refreshing || state.retryDisabled} 
                    onClick={() => filter(page - 1)}>
                    {t('common.previous')}
                  </button>
                  <span className="tw:font-medium">
                    {t('common.pageOf', { page, total: Math.max(1, Math.ceil(state.data.total / state.data.pageSize)) })}
                  </span>
                  <button 
                    type="button" 
                    className={button} 
                    disabled={page * state.data.pageSize >= state.data.total || state.refreshing || state.retryDisabled} 
                    onClick={() => filter(page + 1)}>
                    {t('common.next')}
                  </button>
                </nav>
              </>
            )}
          </div>
        </aside>

        <div className={`tw:flex tw:min-h-0 tw:min-w-0 tw:flex-1 tw:flex-col ${!selected ? 'tw:max-[1000px]:hidden' : ''}`}>
          {selected ? (
            <>
              <Link 
                href={resultsUrl} 
                className="tw:hidden tw:border-b tw:border-slate-200 tw:bg-white tw:px-4 tw:py-3 tw:text-xs tw:font-semibold tw:text-blue-600 tw:no-underline tw:max-[1000px]:block">
                {t('products.backToResults')}
              </Link>
              <ProductDetail key={selected} id={selected} csrfToken={csrfToken} blocked={blocked} />
            </>
          ) : (
            <div className="tw:flex tw:flex-1 tw:flex-col tw:items-center tw:justify-center tw:p-12 tw:text-center tw:bg-slate-50/50">
              <div className="tw:w-16 tw:h-16 tw:rounded-3xl tw:bg-blue-50 tw:border tw:border-blue-200/60 tw:text-blue-600 tw:grid tw:place-items-center tw:mb-4 tw:shadow-xs">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14" /></svg>
              </div>
              <h2 className="tw:text-base tw:font-bold tw:text-slate-900">{t('products.selectProductTitle')}</h2>
              <p className="tw:mt-1 tw:max-w-sm tw:text-xs tw:leading-relaxed tw:text-slate-500">
                {t('products.selectProductDesc')}
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
