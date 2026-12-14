'use client';

import { useEffect, useRef, useState } from 'react';
import {
  customerListTickets,
  customerReadTicket,
  submitCustomerTicketIntent,
  TicketOutcomeUnknown,
  type CustomerTicketIntent,
  type CustomerTicketSummary,
  type CustomerTicketDetail,
  type TicketStatus,
} from '@/lib/ticket-api';
import { CustomerTicketPolicySelect } from './customer-ticket-policy-select';
import { AuthError } from '@/lib/auth-api';
import { ticketEvent } from '@/lib/realtime';
import { TicketHandoffSummary } from './ticket-handoff-summary';
import { useLanguage } from './language-provider';
import { formatAuthError, formatDateCompact, formatDateTime, formatTicketStatus } from '@/lib/i18n';

export type TicketItem = {
  id: string;
  code: string;
  title: string;
  policyCode: string;
  status: TicketStatus;
  statusLabel: string;
  createdAt: string;
};

const statusBadgeStyles: Record<TicketStatus, string> = {
  OPEN: 'tw:bg-amber-50 tw:text-amber-700 tw:border-amber-200/60',
  ASSIGNED: 'tw:bg-blue-50 tw:text-blue-700 tw:border-blue-200/60',
  IN_PROGRESS: 'tw:bg-emerald-50 tw:text-emerald-700 tw:border-emerald-200/60',
  RESOLVED: 'tw:bg-purple-50 tw:text-purple-700 tw:border-purple-200/60',
  CLOSED: 'tw:bg-slate-100 tw:text-slate-600 tw:border-slate-200/60',
};

function CustomerTicketPanel({
  onOpenChat,
  csrfToken = '',
  blocked = false,
  initialTicketId = null,
  onTicketOpened,
}: {
  onOpenChat: () => void;
  initialTicketId?: string | null;
  onTicketOpened?: () => void;
  csrfToken?: string;
  blocked?: boolean;
}) {
  const { locale, t } = useLanguage();
  const tRef = useRef(t);
  useEffect(() => { tRef.current = t; }, [t]);
  const [tickets, setTickets] = useState<CustomerTicketSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filter, setFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [revision, setRevision] = useState(0);

  // Detail Modal
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(initialTicketId);
  const [previousInitialTicketId, setPreviousInitialTicketId] = useState(initialTicketId);
  if (initialTicketId !== previousInitialTicketId) {
    setPreviousInitialTicketId(initialTicketId);
    if (initialTicketId) setSelectedTicketId(initialTicketId);
  }
  useEffect(() => {
    if (initialTicketId) onTicketOpened?.();
  }, [initialTicketId, onTicketOpened]);
  const [ticketDetail, setTicketDetail] = useState<CustomerTicketDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const detailDialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!selectedTicketId) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    detailDialog.current?.focus();
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setSelectedTicketId(null); }
    };
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('keydown', escape); if (previous?.isConnected) previous.focus(); };
  }, [selectedTicketId]);

  // Create Modal
  const intent = useRef<CustomerTicketIntent | null>(null);
  const command = useRef<AbortController | null>(null);
  const [unresolved, setUnresolved] = useState(false);
  const [success, setSuccess] = useState('');
  useEffect(() => () => { command.current?.abort(); command.current = null; intent.current = null; }, []);

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newSubject, setNewSubject] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [selectedPolicyId, setSelectedPolicyId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const createDialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!createModalOpen) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    createDialog.current?.focus();
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); command.current?.abort(); command.current = null; setSubmitting(false); setCreateModalOpen(false); }
    };
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('keydown', escape); if (previous?.isConnected) previous.focus(); };
  }, [createModalOpen]);


  // Realtime WebSocket listener
  useEffect(() => {
    function handleRealtime() {
      setRevision((r) => r + 1);
    }
    window.addEventListener(ticketEvent, handleRealtime);
    return () => window.removeEventListener(ticketEvent, handleRealtime);
  }, []);

  // Fetch ticket list
  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function fetchTickets() {
      setLoading(true);
      setError(null);
      try {
        const res = await customerListTickets(
          {
            status: filter === 'ALL' ? undefined : filter,
            search: searchTerm.trim() || undefined,
            page,
            pageSize: 10,
          },
          controller.signal,
        );
        if (!active) return;
        setTickets(res.items);
        setTotal(res.total);
      } catch (err: unknown) {
        if (!active) return;
        setError(err instanceof AuthError ? formatAuthError(err, tRef.current) : tRef.current('tickets.loadError'));
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchTickets();

    return () => {
      active = false;
      controller.abort();
    };
  }, [filter, searchTerm, page, revision]);

  // Fetch ticket detail
  useEffect(() => {
    if (!selectedTicketId) {
      return;
    }

    let active = true;
    const controller = new AbortController();

    async function fetchDetail() {
      setDetailLoading(true);
      try {
        const res = await customerReadTicket(selectedTicketId!, controller.signal);
        if (!active) return;
        setTicketDetail(res.ticket);
      } catch {
        if (!active) return;
        setTicketDetail(null);
      } finally {
        if (active) setDetailLoading(false);
      }
    }

    fetchDetail();

    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedTicketId]);

  const handleCreateTicket = async () => {
    if (blocked || command.current) return;
    if (!intent.current && (!newSubject.trim() || !newDesc.trim())) { setSubmitError(t('tickets.enterTitleDescError')); return; }
    const checking = Boolean(intent.current);
    if (!intent.current) intent.current = { key: crypto.randomUUID(), operation: 'MANUAL', title: newSubject.trim(), description: newDesc.trim(), policyId: selectedPolicyId || null };
    const current = intent.current, controller = new AbortController(); command.current = controller;
    setSubmitting(true); setUnresolved(true); setSubmitError(null);
    try {
      const res = await submitCustomerTicketIntent(current, csrfToken, controller.signal, checking);
      if (controller.signal.aborted || command.current !== controller || intent.current !== current) return;
      intent.current = null; setUnresolved(false); setNewSubject(''); setNewDesc(''); setSelectedPolicyId('');
      setCreateModalOpen(false); setRevision(r => r + 1);
      setSuccess(t('tickets.createdSuccess', { code: res.ticket.ticketCode })); setSelectedTicketId(res.ticket.id);
    } catch (err) {
      if (!controller.signal.aborted && command.current === controller) {
        setSubmitError(err instanceof AuthError && err.status === 400
          ? t('tickets.checkFieldsError')
          : err instanceof TicketOutcomeUnknown
            ? t('tickets.confirmUnknownError')
            : err instanceof AuthError
              ? formatAuthError(err, t)
              : t('tickets.outcomeUnknownFallback'));
        if (err instanceof AuthError && [400, 404, 409].includes(err.status)) { intent.current = null; setUnresolved(false); }
      }
    } finally {
      if (command.current === controller) { command.current = null; setSubmitting(false); }
    }
  };
  function closeCreate() { command.current?.abort(); command.current = null; setSubmitting(false); setCreateModalOpen(false); }

  return (
    <div className="tw:space-y-6 tw:animate-in tw:fade-in-50">
      
      {success && <p role="status" className="tw:text-sm tw:text-emerald-700">{success}</p>}
      {/* Top Header Card & Filter Bar */}
      <div className="tw:bg-white tw:border tw:border-slate-200/80 tw:rounded-2xl tw:p-6 tw:shadow-xs">
        <div className="tw:flex tw:flex-col tw:sm:flex-row tw:sm:items-center tw:justify-between tw:gap-4 tw:mb-4">
          <div>
            <h2 className="tw:text-lg tw:font-extrabold tw:text-slate-900 tw:tracking-tight">
              {t('tickets.customerTitle')}
            </h2>
            <p className="tw:text-xs tw:text-slate-500 tw:mt-0.5">
              {t('tickets.customerSubtitle')}
            </p>
          </div>
          <button
            type="button"
            aria-label={t('tickets.newTicket')}
            disabled={blocked}
            onClick={() => {
              setSubmitError(null);
              setCreateModalOpen(true);
            }}
            className="tw:py-2 tw:px-4 tw:rounded-xl tw:bg-emerald-600 tw:hover:bg-emerald-700 tw:disabled:opacity-40 tw:text-white tw:text-xs tw:font-bold tw:flex tw:items-center tw:gap-1.5 tw:shadow-xs tw:cursor-pointer tw:self-start tw:sm:self-auto"
          >
            <span className="tw:text-sm">＋</span>
            {t('tickets.newTicket')}
          </button>
        </div>

        {/* Filter & Search Bar */}
        <div className="tw:flex tw:flex-col tw:sm:flex-row tw:items-start tw:sm:items-center tw:justify-between tw:gap-3 tw:pt-3 tw:border-t tw:border-slate-100">
          <div className="tw:flex tw:gap-1.5 tw:overflow-x-auto tw:w-full tw:sm:w-auto tw:pb-1 tw:sm:pb-0">
            {[
              { id: 'ALL', label: t('tickets.status.ALL') },
              { id: 'OPEN', label: t('tickets.status.OPEN') },
              { id: 'ASSIGNED', label: t('tickets.status.ASSIGNED') },
              { id: 'IN_PROGRESS', label: t('tickets.status.IN_PROGRESS') },
              { id: 'RESOLVED', label: t('tickets.status.RESOLVED') },
              { id: 'CLOSED', label: t('tickets.status.CLOSED') },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setFilter(tab.id);
                  setPage(1);
                }}
                className={`tw:px-3 tw:py-1.5 tw:rounded-xl tw:text-xs tw:font-semibold tw:cursor-pointer tw:transition-colors tw:whitespace-nowrap ${
                  filter === tab.id
                    ? 'tw:bg-slate-900 tw:text-white'
                    : 'tw:bg-slate-100 tw:text-slate-600 tw:hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="tw:relative tw:w-full tw:sm:w-64">
            <input
              type="text"
              aria-label={t('tickets.searchCustomerLabel')} maxLength={100} placeholder={t('tickets.searchCustomerPlaceholder')}
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              className="tw:w-full tw:rounded-xl tw:border tw:border-slate-200 tw:bg-slate-50 tw:px-3 tw:py-1.5 tw:text-xs tw:text-slate-800 tw:focus:outline-hidden tw:focus:border-emerald-500 tw:focus:bg-white"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="tw:absolute tw:right-2.5 tw:top-1/2 tw:-translate-y-1/2 tw:text-slate-400 tw:hover:text-slate-600 tw:text-xs tw:cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Ticket List View */}
      {loading ? (
        <div className="tw:py-12 tw:text-center tw:text-xs tw:text-slate-500">
          <div className="tw:inline-block tw:w-5 tw:h-5 tw:border-2 tw:border-emerald-600 tw:border-t-transparent tw:rounded-full tw:animate-spin tw:mb-2" />
          <p>{t('tickets.loading')}</p>
        </div>
      ) : error ? (
        <div className="tw:p-4 tw:rounded-2xl tw:bg-red-50 tw:border tw:border-red-200 tw:text-xs tw:text-red-700">
          {error}
        </div>
      ) : tickets.length === 0 ? (
        <div className="tw:bg-white tw:border tw:border-slate-200/80 tw:rounded-2xl tw:p-12 tw:text-center tw:space-y-3">
          <div className="tw:w-12 tw:h-12 tw:rounded-full tw:bg-slate-100 tw:text-slate-400 tw:flex tw:items-center tw:justify-center tw:mx-auto tw:text-xl">
            📋
          </div>
          <div className="tw:text-sm tw:font-bold tw:text-slate-700">{t('tickets.emptyTitle')}</div>
          <p className="tw:text-xs tw:text-slate-400 tw:max-w-sm tw:mx-auto">
            {searchTerm || filter !== 'ALL'
              ? t('tickets.emptyFilter')
              : t('tickets.emptyCustomer')}
          </p>
        </div>
      ) : (
        <div className="tw:grid tw:grid-cols-1 tw:gap-3">
          {tickets.map((ticket) => {
            const badgeStyle = statusBadgeStyles[ticket.status] || 'tw:bg-slate-100 tw:text-slate-700 tw:border-slate-200';
            return (
              <div
                key={ticket.id}
                onClick={() => setSelectedTicketId(ticket.id)}
                className="tw:bg-white tw:border tw:border-slate-200/80 tw:rounded-2xl tw:p-4 tw:shadow-xs tw:hover:border-slate-300 tw:hover:shadow-sm tw:transition-all tw:cursor-pointer tw:flex tw:items-center tw:justify-between tw:gap-4"
              >
                <div className="tw:space-y-1 tw:min-w-0">
                  <div className="tw:flex tw:items-center tw:gap-2">
                    <span className="tw:font-mono tw:font-bold tw:text-xs tw:text-emerald-700">
                      {ticket.ticketCode}
                    </span>
                    <span
                      className={`tw:px-2 tw:py-0.5 tw:rounded-full tw:text-[10px] tw:font-bold tw:border ${badgeStyle}`}
                    >
                      {formatTicketStatus(ticket.status, t)}
                    </span>
                    {ticket.policyNumber && (
                      <span className="tw:text-[11px] tw:text-slate-400">
                        • {t('tickets.policyPrefix')} <strong className="tw:text-slate-600">{ticket.policyNumber}</strong>
                      </span>
                    )}
                  </div>
                  <h4 className="tw:text-sm tw:font-bold tw:text-slate-900 tw:truncate">
                    {ticket.title}
                  </h4>
                  <p className="tw:text-[11px] tw:text-slate-400">
                    {t('tickets.createdPrefix')} {formatDateCompact(ticket.createdAt, locale)}
                  </p>
                </div>

                <div className="tw:flex tw:items-center tw:gap-2 tw:shrink-0">
                  <span className="tw:text-xs tw:font-semibold tw:text-emerald-600 tw:hidden tw:sm:inline">
                    {t('tickets.viewDetails')}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <nav aria-label={t('tickets.paginationLabel')} className="tw:flex tw:items-center tw:justify-between tw:text-sm">
        <span>{t('tickets.paginationSummary', { total, page })}</span>
        <button type="button" disabled={loading || page <= 1} onClick={() => setPage(value => value - 1)}>{t('common.previous')}</button>
        <button type="button" disabled={loading || page * 10 >= total} onClick={() => setPage(value => value + 1)}>{t('common.next')}</button>
      </nav>
      {/* DETAIL MODAL */}
      {selectedTicketId && (
        <div
          role="dialog"
          aria-label={t('tickets.detailsDialogLabel')}
          ref={detailDialog}
          tabIndex={-1}
          aria-modal="true"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelectedTicketId(null);
          }}
          className="tw:fixed tw:inset-0 tw:bg-slate-900/40 tw:backdrop-blur-xs tw:z-50 tw:flex tw:items-center tw:justify-center tw:p-4"
        >
          <div className="tw:bg-white tw:rounded-2xl tw:max-w-lg tw:w-full tw:max-h-[90dvh] tw:flex tw:flex-col tw:shadow-2xl tw:overflow-hidden tw:border tw:border-slate-200 tw:animate-in tw:fade-in-50">
            <div className="tw:shrink-0 tw:flex tw:items-start tw:justify-between tw:gap-3 tw:border-b tw:border-slate-100 tw:px-6 tw:pt-6 tw:pb-3">
              <div className="tw:min-w-0">
                <span className="tw:font-mono tw:font-bold tw:text-xs tw:text-emerald-700">
                  {ticketDetail?.ticketCode || t('tickets.detailsDialogLabel')}
                </span>
                <h3 className="tw:text-sm tw:font-bold tw:text-slate-900 tw:mt-0.5 tw:break-words">
                  {ticketDetail?.title || t('common.loading')}
                </h3>
              </div>
              <button
                type="button"
                aria-label={t('tickets.closeDetailsAria')}
                onClick={() => setSelectedTicketId(null)}
                className="tw:shrink-0 tw:text-slate-400 tw:hover:text-slate-600 tw:p-1 tw:rounded-lg tw:cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="tw:min-h-0 tw:flex-1 tw:overflow-y-auto tw:px-6 tw:py-4">
              {detailLoading ? (
                <div className="tw:py-8 tw:text-center tw:text-xs tw:text-slate-500">
                  <div className="tw:inline-block tw:w-5 tw:h-5 tw:border-2 tw:border-emerald-600 tw:border-t-transparent tw:rounded-full tw:animate-spin tw:mb-2" />
                  <p>{t('tickets.loadingDetails')}</p>
                </div>
              ) : ticketDetail && ticketDetail.id === selectedTicketId ? (
                <div className="tw:space-y-3 tw:text-xs">
                  <div className="tw:bg-slate-50 tw:p-3.5 tw:rounded-xl tw:border tw:border-slate-200/70 tw:space-y-2">
                    <div className="tw:flex tw:items-center tw:justify-between">
                      <span className="tw:text-slate-400 tw:font-medium">{t('tickets.statusColon')}</span>
                      <span
                        className={`tw:px-2.5 tw:py-0.5 tw:rounded-full tw:text-[11px] tw:font-bold tw:border ${
                          statusBadgeStyles[ticketDetail.status] || ''
                        }`}
                      >
                        {formatTicketStatus(ticketDetail.status, t)}
                      </span>
                    </div>

                    {ticketDetail.policyNumber && (
                      <div className="tw:flex tw:items-center tw:justify-between">
                        <span className="tw:text-slate-400 tw:font-medium">{t('tickets.relatedPolicyColon')}</span>
                        <span className="tw:font-mono tw:font-semibold tw:text-slate-800">
                          {ticketDetail.policyNumber}
                        </span>
                      </div>
                    )}

                    <div className="tw:flex tw:items-center tw:justify-between">
                      <span className="tw:text-slate-400 tw:font-medium">{t('tickets.createdPrefix')}</span>
                      <span className="tw:text-slate-700">
                        {formatDateTime(ticketDetail.createdAt, locale)}
                      </span>
                    </div>

                    {ticketDetail.assignedStaff && (
                      <div className="tw:flex tw:items-center tw:justify-between">
                        <span className="tw:text-slate-400 tw:font-medium">{t('tickets.assignedStaffColon')}</span>
                        <span className="tw:font-semibold tw:text-slate-800">
                          {ticketDetail.assignedStaff.fullName}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Confirmed / Manual Content */}
                  {ticketDetail.confirmedContent && (
                    <div className="tw:bg-white tw:border tw:border-slate-200 tw:rounded-xl tw:p-3.5 tw:space-y-1.5">
                      <span className="tw:text-slate-400 tw:font-medium tw:block">{t('tickets.savedContent')}</span>
                      <p className="tw:text-slate-700 tw:whitespace-pre-line tw:leading-relaxed tw:break-words">
                        {(ticketDetail.confirmedContent.description as string) || (ticketDetail.confirmedContent.title as string) || t('tickets.noDescription')}
                      </p>
                      <TicketHandoffSummary handoff={ticketDetail.confirmedContent.handoff} />
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            <div className="tw:shrink-0 tw:flex tw:items-center tw:justify-between tw:px-6 tw:pt-3 tw:pb-6 tw:border-t tw:border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setSelectedTicketId(null);
                  onOpenChat();
                }}
                className="tw:px-3.5 tw:py-1.5 tw:rounded-xl tw:bg-blue-50 tw:hover:bg-blue-100 tw:text-blue-700 tw:text-xs tw:font-semibold tw:cursor-pointer tw:flex tw:items-center tw:gap-1.5"
              >
                <span>{t('tickets.contactAdvisor')}</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedTicketId(null)}
                className="tw:px-4 tw:py-1.5 tw:rounded-xl tw:bg-slate-200 tw:hover:bg-slate-300 tw:text-slate-700 tw:text-xs tw:font-semibold tw:cursor-pointer"
              >
                {t('common.close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE MODAL */}
      {createModalOpen && (
        <div
          role="dialog"
          aria-label={t('tickets.newTicket')}
          ref={createDialog} tabIndex={-1}
          aria-modal="true"
          className="tw:fixed tw:inset-0 tw:bg-slate-900/40 tw:backdrop-blur-xs tw:z-50 tw:flex tw:items-center tw:justify-center tw:p-4"
        >
          <div className="tw:bg-white tw:rounded-2xl tw:max-w-md tw:max-h-[90dvh] tw:w-full tw:flex tw:flex-col tw:shadow-2xl tw:overflow-hidden tw:border tw:border-slate-200 tw:animate-in tw:fade-in-50">
            <div className="tw:shrink-0 tw:flex tw:items-center tw:justify-between tw:border-b tw:border-slate-100 tw:px-6 tw:pt-6 tw:pb-3">
              <div>
                <h3 className="tw:text-sm tw:font-bold tw:text-slate-900">{t('tickets.newTicket')}</h3>
                <p className="tw:text-xs tw:text-slate-500 tw:mt-0.5">{t('tickets.newTicketSubtitle')}</p>
              </div>
              <button
                type="button"
                aria-label={t('tickets.closeFormAria')}
                onClick={closeCreate}
                className="tw:text-slate-400 tw:hover:text-slate-600 tw:p-1 tw:rounded-lg tw:cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="tw:min-h-0 tw:flex-1 tw:overflow-y-auto tw:px-6 tw:py-4 tw:space-y-4">
              {submitError && (
                <div role="alert" className="tw:p-3 tw:rounded-xl tw:bg-red-50 tw:border tw:border-red-200 tw:text-xs tw:text-red-700">
                  {submitError}
                  {unresolved && !submitting && <button type="button" onClick={() => { intent.current = null; setUnresolved(false); setSubmitError(null); setNewSubject(''); setNewDesc(''); setSelectedPolicyId(''); }} className="tw:block tw:mt-2 tw:underline">{t('tickets.startDifferentRequest')}</button>}
                </div>
              )}

              <div className="tw:space-y-3 tw:text-xs">
                <CustomerTicketPolicySelect value={selectedPolicyId} onChange={setSelectedPolicyId} disabled={unresolved || blocked} />

                <div>
                  <label className="tw:block tw:font-semibold tw:text-slate-700 tw:mb-1">
                    {t('tickets.ticketTitleLabel')} <span className="tw:text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder={t('tickets.ticketTitlePlaceholder')}
                    aria-label={t('tickets.ticketTitleLabel')} disabled={unresolved || blocked} value={newSubject}
                    onChange={(e) => setNewSubject(e.target.value)}
                    maxLength={255}
                    className="tw:w-full tw:rounded-xl tw:border tw:border-slate-200 tw:px-3 tw:py-2 tw:text-xs tw:text-slate-900 tw:focus:outline-hidden tw:focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="tw:block tw:font-semibold tw:text-slate-700 tw:mb-1">
                    {t('tickets.descriptionLabel')} <span className="tw:text-red-500">*</span>
                  </label>
                  <textarea
                    rows={4}
                    placeholder={t('tickets.descriptionPlaceholder')}
                    aria-label={t('tickets.descriptionAria')} disabled={unresolved || blocked} value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    maxLength={4000}
                    className="tw:w-full tw:rounded-xl tw:border tw:border-slate-200 tw:px-3 tw:py-2 tw:text-xs tw:text-slate-900 tw:focus:outline-hidden tw:focus:border-emerald-500 tw:resize-none"
                  />
                </div>

                <div className="tw:bg-blue-50 tw:border tw:border-blue-200/60 tw:p-3 tw:rounded-xl tw:text-[11px] tw:text-blue-800">
                  {t('tickets.saveNotice')}
                </div>
              </div>
            </div>

            <div className="tw:shrink-0 tw:flex tw:items-center tw:justify-end tw:gap-2 tw:px-6 tw:pt-3 tw:pb-6 tw:border-t tw:border-slate-100">
              <button
                type="button"
                disabled={submitting || blocked}
                onClick={closeCreate}
                className="tw:px-3.5 tw:py-1.5 tw:rounded-xl tw:border tw:border-slate-200 tw:text-slate-600 tw:text-xs tw:font-semibold tw:hover:bg-slate-50 tw:cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={submitting || blocked}
                onClick={handleCreateTicket}
                className="tw:px-4 tw:py-1.5 tw:rounded-xl tw:bg-emerald-600 tw:text-white tw:text-xs tw:font-bold tw:hover:bg-emerald-700 tw:cursor-pointer tw:shadow-xs"
              >
                {submitting ? t('tickets.checking') : unresolved ? t('tickets.checkAndRetry') : t('tickets.submitRequest')}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

export function CustomerTickets(props: Parameters<typeof CustomerTicketPanel>[0]) {
  const { t } = useLanguage();
  return props.blocked ? <p role="status">{t('common.verifyingSession')}</p> : <CustomerTicketPanel {...props} />;
}
