'use client';

import Link from 'next/link';
import type { Actor } from '@/lib/auth-api';
import type { OwnProfile } from '@/lib/customer-api';
import { policyDate, policyMoney, type Policy } from '@/lib/policy-api';
import type { CustomerTicketSummary } from '@/lib/ticket-api';
import type { CustomerConversation } from '@/lib/conversation-api';
import {
  formatConversationChannel,
  formatConversationSubject,
  formatDateCompact,
  formatDateShort,
  formatPolicyStatus,
  formatTicketStatus,
} from '@/lib/i18n';
import { useLanguage } from './language-provider';
import type { CustomerTab } from './customer-header';

export function CustomerAdvisor({
  actor,
  profile,
  policies = [],
  tickets = [],
  ticketsTotal = 0,
  conversations = [],
  loading = false,
  onNavigateTab,
  onOpenTicket,
  onOpenConversation,
}: {
  actor: Actor;
  profile: OwnProfile | null;
  policies?: Policy[];
  tickets?: CustomerTicketSummary[];
  ticketsTotal?: number;
  conversations?: CustomerConversation[];
  loading?: boolean;
  onNavigateTab: (tab: CustomerTab) => void;
  onOpenTicket?: (ticketId: string) => void;
  onOpenConversation?: (conversationId: string) => void;
}) {
  const { locale, t } = useLanguage();
  const staff = profile?.staff;
  const assignmentStatus = profile?.assignmentStatus ?? 'UNASSIGNED';
  const isAssigned = assignmentStatus === 'ASSIGNED' && Boolean(staff);
  const currentStaff = isAssigned ? staff : null;
  const isUnavailable = assignmentStatus === 'STAFF_UNAVAILABLE';
  const activePoliciesCount = policies.filter(p => p.status === 'ACTIVE').length;
  const openTicketsCount = tickets.filter(item => ['OPEN', 'ASSIGNED', 'IN_PROGRESS'].includes(item.status)).length;

  return (
    <div className="tw:space-y-6 tw:animate-in tw:fade-in-50">
      {/* Top Header Card */}
      <div className="tw:bg-white tw:border tw:border-slate-200/80 tw:rounded-2xl tw:p-6 tw:shadow-xs">
        <div className="tw:flex tw:flex-col tw:sm:flex-row tw:sm:items-center tw:justify-between tw:gap-4">
          <div>
            <h2 className="tw:text-lg tw:font-extrabold tw:text-slate-900 tw:tracking-tight">
              {t('customerAdvisor.title')}
            </h2>
            <p className="tw:text-xs tw:text-slate-500 tw:mt-1">
              {t('customerAdvisor.subtitle')}
            </p>
          </div>
          <div>
            {isAssigned ? (
              <span className="tw:inline-flex tw:items-center tw:gap-1.5 tw:px-3 tw:py-1 tw:rounded-full tw:text-xs tw:font-semibold tw:bg-emerald-50 tw:text-emerald-700 tw:border tw:border-emerald-200">
                <span className="tw:w-2 tw:h-2 tw:rounded-full tw:bg-emerald-500" />
                {t('customerAdvisor.statusAssigned')}
              </span>
            ) : isUnavailable ? (
              <span className="tw:inline-flex tw:items-center tw:gap-1.5 tw:px-3 tw:py-1 tw:rounded-full tw:text-xs tw:font-semibold tw:bg-amber-50 tw:text-amber-700 tw:border tw:border-amber-200">
                {t('customerAdvisor.statusUnavailable')}
              </span>
            ) : (
              <span className="tw:inline-flex tw:items-center tw:gap-1.5 tw:px-3 tw:py-1 tw:rounded-full tw:text-xs tw:font-semibold tw:bg-slate-100 tw:text-slate-600 tw:border tw:border-slate-200">
                {t('customerAdvisor.statusUnassigned')}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Main Grid: 2 Columns */}
      <div className="tw:grid tw:grid-cols-1 tw:lg:grid-cols-12 tw:gap-6">
        {/* Left Column: Assigned Staff Card (7 cols) */}
        <div className="tw:lg:col-span-7 tw:space-y-6">
          {currentStaff ? (
            <div className="tw:bg-white tw:border tw:border-slate-200/80 tw:rounded-2xl tw:p-6 tw:shadow-xs tw:flex tw:flex-col tw:items-center tw:text-center">
              {/* Avatar */}
              <div className="tw:relative tw:w-20 tw:h-20 tw:rounded-full tw:bg-gradient-to-br tw:from-slate-900 tw:to-slate-800 tw:text-white tw:text-2xl tw:font-extrabold tw:flex tw:items-center tw:justify-center tw:shadow-md tw:mb-4">
                <span>
                  {currentStaff.fullName
                    .split(' ')
                    .filter(Boolean)
                    .map(w => w[0])
                    .slice(0, 2)
                    .join('')}
                </span>
              </div>

              {/* Name & Role */}
              <h3 className="tw:text-xl tw:font-extrabold tw:text-slate-900">
                {currentStaff.fullName}
              </h3>
              <p className="tw:text-xs tw:font-semibold tw:text-emerald-700 tw:mt-0.5">
                {t('customerAdvisor.roleTitle')}
              </p>

              {/* Real Portfolio & Support Metrics Strip */}
              <div className="tw:grid tw:grid-cols-3 tw:gap-2.5 tw:w-full tw:mt-5">
                <div className="tw:rounded-xl tw:border tw:border-slate-200/70 tw:bg-slate-50/70 tw:p-3 tw:text-center">
                  <div className="tw:text-lg tw:font-extrabold tw:text-slate-900 tw:tabular-nums">
                    {activePoliciesCount}
                  </div>
                  <div className="tw:text-[11px] tw:font-semibold tw:text-slate-700 tw:mt-0.5">
                    {t('customerAdvisor.metricPolicies')}
                  </div>
                  <div className="tw:text-[10px] tw:text-slate-400">
                    {t('customerAdvisor.metricPoliciesSub', { total: policies.length })}
                  </div>
                </div>
                <div className="tw:rounded-xl tw:border tw:border-slate-200/70 tw:bg-slate-50/70 tw:p-3 tw:text-center">
                  <div className="tw:text-lg tw:font-extrabold tw:text-slate-900 tw:tabular-nums">
                    {openTicketsCount}
                  </div>
                  <div className="tw:text-[11px] tw:font-semibold tw:text-slate-700 tw:mt-0.5">
                    {t('customerAdvisor.metricTickets')}
                  </div>
                  <div className="tw:text-[10px] tw:text-slate-400">
                    {t('customerAdvisor.metricTicketsSub', { total: ticketsTotal })}
                  </div>
                </div>
                <div className="tw:rounded-xl tw:border tw:border-slate-200/70 tw:bg-slate-50/70 tw:p-3 tw:text-center">
                  <div className="tw:text-lg tw:font-extrabold tw:text-slate-900 tw:tabular-nums">
                    {conversations.length}
                  </div>
                  <div className="tw:text-[11px] tw:font-semibold tw:text-slate-700 tw:mt-0.5">
                    {t('customerAdvisor.metricConversations')}
                  </div>
                  <div className="tw:text-[10px] tw:text-slate-400">
                    {t('customerAdvisor.metricConversationsSub')}
                  </div>
                </div>
              </div>

              {/* Direct Contact List (only real fields from Core API) */}
              <div className="tw:w-full tw:space-y-2.5 tw:text-left tw:mt-5 tw:mb-5">
                <div className="tw:flex tw:items-center tw:gap-3 tw:p-3 tw:bg-slate-50/70 tw:border tw:border-slate-200/70 tw:rounded-xl">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="tw:text-slate-400 tw:shrink-0">
                    <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                    <polyline points="22,6 12,13 2,6" />
                  </svg>
                  <div className="tw:min-w-0 tw:flex-1">
                    <div className="tw:text-[10px] tw:text-slate-400 tw:font-medium">{t('customerAdvisor.officialEmail')}</div>
                    <div className="tw:text-xs tw:font-semibold tw:text-slate-900 tw:truncate">
                      {currentStaff.email ? (
                        <a href={`mailto:${currentStaff.email}`} className="tw:text-emerald-700 tw:hover:underline tw:no-underline">
                          {currentStaff.email}
                        </a>
                      ) : (
                        t('common.notProvided')
                      )}
                    </div>
                  </div>
                </div>

                <div className="tw:flex tw:items-center tw:gap-3 tw:p-3 tw:bg-slate-50/70 tw:border tw:border-slate-200/70 tw:rounded-xl">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="tw:text-slate-400 tw:shrink-0">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                  </svg>
                  <div className="tw:min-w-0 tw:flex-1">
                    <div className="tw:text-[10px] tw:text-slate-400 tw:font-medium">{t('customerAdvisor.directPhone')}</div>
                    <div className="tw:text-xs tw:font-semibold tw:text-slate-900">
                      {currentStaff.phone ? (
                        <a href={`tel:${currentStaff.phone}`} className="tw:text-emerald-700 tw:hover:underline tw:no-underline">
                          {currentStaff.phone}
                        </a>
                      ) : (
                        t('common.notProvided')
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Working Action Buttons */}
              <div className="tw:w-full tw:space-y-2.5">
                <button
                  type="button"
                  onClick={() => onNavigateTab('chat')}
                  className="tw:w-full tw:py-2.5 tw:px-4 tw:rounded-xl tw:bg-emerald-600 tw:hover:bg-emerald-700 tw:text-white tw:text-xs tw:font-bold tw:flex tw:items-center tw:justify-center tw:gap-2 tw:shadow-xs tw:transition-all tw:cursor-pointer"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  </svg>
                  <span>{t('customerAdvisor.messageSpecialist')}</span>
                </button>

                <div className="tw:grid tw:grid-cols-2 tw:gap-2.5">
                  <button
                    type="button"
                    onClick={() => onNavigateTab('tickets')}
                    className="tw:py-2 tw:px-3 tw:rounded-xl tw:border tw:border-slate-200 tw:bg-white tw:hover:bg-slate-50 tw:text-slate-700 tw:text-xs tw:font-semibold tw:transition-colors tw:cursor-pointer"
                  >
                    {t('customerAdvisor.openTicketsAction')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('policies')}
                    className="tw:py-2 tw:px-3 tw:rounded-xl tw:border tw:border-slate-200 tw:bg-white tw:hover:bg-slate-50 tw:text-slate-700 tw:text-xs tw:font-semibold tw:transition-colors tw:cursor-pointer"
                  >
                    {t('customerAdvisor.viewPoliciesAction')}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="tw:bg-white tw:border tw:border-slate-200/80 tw:rounded-2xl tw:p-8 tw:shadow-xs tw:text-center tw:space-y-4">
              <div className="tw:mx-auto tw:w-14 tw:h-14 tw:rounded-2xl tw:bg-slate-100 tw:text-slate-500 tw:flex tw:items-center tw:justify-center">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
              </div>
              <div className="tw:space-y-1.5 tw:max-w-md tw:mx-auto">
                <h3 className="tw:text-base tw:font-bold tw:text-slate-900">
                  {isUnavailable ? t('customerAdvisor.unavailableTitle') : t('customerAdvisor.unassignedTitle')}
                </h3>
                <p className="tw:text-xs tw:text-slate-500 tw:leading-relaxed">
                  {isUnavailable ? t('customerAdvisor.unavailableBody') : t('customerAdvisor.unassignedBody')}
                </p>
              </div>
              <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-center tw:gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigateTab('chat')}
                  className="tw:inline-flex tw:items-center tw:justify-center tw:gap-2 tw:py-2.5 tw:px-5 tw:rounded-xl tw:bg-slate-900 tw:hover:bg-slate-800 tw:text-white tw:text-xs tw:font-bold tw:shadow-xs tw:transition-all tw:cursor-pointer"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  </svg>
                  <span>{t('customerAdvisor.openAiChat')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('tickets')}
                  className="tw:inline-flex tw:items-center tw:justify-center tw:py-2.5 tw:px-4 tw:rounded-xl tw:border tw:border-slate-200 tw:bg-white tw:hover:bg-slate-50 tw:text-slate-700 tw:text-xs tw:font-bold tw:transition-colors tw:cursor-pointer"
                >
                  {t('customerAdvisor.openTicketsAction')}
                </button>
              </div>
            </div>
          )}

          {/* Real Recent Support Activity Card (Conversations & Tickets) */}
          <div className="tw:bg-white tw:border tw:border-slate-200/80 tw:rounded-2xl tw:p-6 tw:shadow-xs tw:space-y-5">
            <div>
              <h3 className="tw:text-sm tw:font-extrabold tw:text-slate-900">
                {t('customerAdvisor.recentActivityTitle')}
              </h3>
              <p className="tw:text-xs tw:text-slate-500 tw:mt-0.5">
                {t('customerAdvisor.recentActivitySubtitle')}
              </p>
            </div>

            <div className="tw:grid tw:grid-cols-1 tw:sm:grid-cols-2 tw:gap-4">
              {/* Recent Conversations */}
              <div className="tw:space-y-2.5">
                <div className="tw:flex tw:items-center tw:justify-between">
                  <span className="tw:text-[11px] tw:font-bold tw:uppercase tw:tracking-wider tw:text-slate-400">
                    {t('customerAdvisor.recentConversationsLabel')}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('chat')}
                    className="tw:text-[11px] tw:font-semibold tw:text-emerald-700 tw:hover:underline tw:cursor-pointer"
                  >
                    {t('customerHome.viewAllTicketsLink')}
                  </button>
                </div>
                {conversations.length > 0 ? (
                  <div className="tw:space-y-2">
                    {conversations.slice(0, 3).map(conv => (
                      <button
                        key={conv.id}
                        type="button"
                        onClick={() => (onOpenConversation ? onOpenConversation(conv.id) : onNavigateTab('chat'))}
                        className="tw:w-full tw:text-left tw:rounded-xl tw:border tw:border-slate-200/70 tw:bg-slate-50/70 tw:p-3 tw:hover:border-emerald-300 tw:transition-colors tw:cursor-pointer"
                      >
                        <div className="tw:flex tw:items-center tw:justify-between tw:gap-2">
                          <span className="tw:text-xs tw:font-semibold tw:text-slate-900 tw:truncate">
                            {formatConversationSubject(conv.subject, t)}
                          </span>
                          <span className="tw:text-[10px] tw:text-slate-400 tw:shrink-0">
                            {formatDateShort(conv.activityAt, locale)}
                          </span>
                        </div>
                        <span className="tw:text-[11px] tw:text-slate-500 tw:mt-0.5 tw:block">
                          {formatConversationChannel(conv.entryType, t)}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="tw:rounded-xl tw:border tw:border-slate-200/70 tw:bg-slate-50/60 tw:p-4 tw:text-xs tw:text-slate-500">
                    {t('customerAdvisor.noRecentConversations')}
                  </div>
                )}
              </div>

              {/* Recent Tickets */}
              <div className="tw:space-y-2.5">
                <div className="tw:flex tw:items-center tw:justify-between">
                  <span className="tw:text-[11px] tw:font-bold tw:uppercase tw:tracking-wider tw:text-slate-400">
                    {t('customerAdvisor.recentTicketsLabel')}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('tickets')}
                    className="tw:text-[11px] tw:font-semibold tw:text-emerald-700 tw:hover:underline tw:cursor-pointer"
                  >
                    {t('customerHome.viewAllTicketsLink')}
                  </button>
                </div>
                {tickets.length > 0 ? (
                  <div className="tw:space-y-2">
                    {tickets.slice(0, 3).map(ticket => (
                      <button
                        key={ticket.id}
                        type="button"
                        onClick={() => (onOpenTicket ? onOpenTicket(ticket.id) : onNavigateTab('tickets'))}
                        className="tw:w-full tw:text-left tw:rounded-xl tw:border tw:border-slate-200/70 tw:bg-slate-50/70 tw:p-3 tw:hover:border-emerald-300 tw:transition-colors tw:cursor-pointer"
                      >
                        <div className="tw:flex tw:items-center tw:justify-between tw:gap-2">
                          <span className="tw:font-mono tw:text-[11px] tw:font-bold tw:text-slate-700">
                            {ticket.ticketCode}
                          </span>
                          <span className="tw:text-[10px] tw:font-semibold tw:text-slate-600">
                            {formatTicketStatus(ticket.status, t)}
                          </span>
                        </div>
                        <p className="tw:text-xs tw:font-semibold tw:text-slate-900 tw:truncate tw:mt-0.5">
                          {ticket.title}
                        </p>
                        <span className="tw:text-[10px] tw:text-slate-400 tw:mt-0.5 tw:block">
                          {formatDateCompact(ticket.createdAt, locale)}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="tw:rounded-xl tw:border tw:border-slate-200/70 tw:bg-slate-50/60 tw:p-4 tw:text-xs tw:text-slate-500">
                    {t('customerAdvisor.noRecentTickets')}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Real Customer Policies & Scope (5 cols) */}
        <div className="tw:lg:col-span-5 tw:space-y-6">
          {/* Customer's Actual Policies Card */}
          <div className="tw:bg-white tw:border tw:border-slate-200/80 tw:rounded-2xl tw:p-6 tw:shadow-xs">
            <h3 className="tw:text-sm tw:font-extrabold tw:text-slate-900 tw:mb-3">
              {t('customerAdvisor.yourPoliciesTitle')}
            </h3>

            {loading ? (
              <p className="tw:text-xs tw:text-slate-500 tw:py-4">{t('common.loading')}</p>
            ) : policies.length === 0 ? (
              <div className="tw:bg-slate-50 tw:border tw:border-slate-200/70 tw:rounded-xl tw:p-4 tw:text-xs tw:text-slate-500">
                {t('customerAdvisor.noPolicies')}
              </div>
            ) : (
              <div className="tw:space-y-3">
                {policies.slice(0, 3).map(policy => (
                  <div key={policy.id} className="tw:bg-slate-50 tw:border tw:border-slate-200/70 tw:rounded-xl tw:p-4">
                    <div className="tw:flex tw:items-center tw:justify-between tw:gap-2 tw:mb-2">
                      <span className="tw:font-mono tw:text-xs tw:font-bold tw:bg-white tw:border tw:border-slate-200 tw:px-2 tw:py-0.5 tw:rounded-md tw:text-slate-700">
                        #{policy.policyNumber}
                      </span>
                      <span
                        className={`tw:text-[11px] tw:font-bold tw:px-2 tw:py-0.5 tw:rounded-full ${
                          policy.status === 'ACTIVE'
                            ? 'tw:text-emerald-700 tw:bg-emerald-50'
                            : policy.status === 'PENDING'
                              ? 'tw:text-amber-700 tw:bg-amber-50'
                              : 'tw:text-slate-600 tw:bg-slate-200/70'
                        }`}
                      >
                        ● {formatPolicyStatus(policy.status, t)}
                      </span>
                    </div>
                    <div className="tw:text-sm tw:font-bold tw:text-slate-900 tw:mb-1">
                      {policy.product.name}
                    </div>
                    <div className="tw:text-xs tw:text-slate-500 tw:space-y-1 tw:mt-2">
                      <div>
                        {t('customerAdvisor.policyholder')} <strong>{profile?.customer?.fullName ?? actor.fullName}</strong>
                      </div>
                      <div>
                        {t('customerAdvisor.sumAssured')} <strong>{policyMoney(policy.sumAssured, policy.currency, locale)}</strong>
                      </div>
                      <div>
                        {t('customerAdvisor.nextPremiumDue')}{' '}
                        <strong className="tw:text-amber-700">{policyDate(policy.nextDueDate, locale)}</strong>
                      </div>
                    </div>
                    <div className="tw:mt-3 tw:pt-2.5 tw:border-t tw:border-slate-200">
                      <Link
                        href={`/customer/policies/${encodeURIComponent(policy.id)}`}
                        className="tw:text-xs tw:font-bold tw:text-blue-600 tw:hover:text-blue-700 tw:inline-flex tw:items-center tw:gap-1 tw:no-underline"
                      >
                        {t('customerAdvisor.viewPolicyDetails')}
                      </Link>
                    </div>
                  </div>
                ))}
                {policies.length > 3 && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('policies')}
                    className="tw:text-xs tw:font-bold tw:text-blue-600 tw:hover:underline tw:cursor-pointer"
                  >
                    {t('customerAdvisor.viewAllPolicies', { count: policies.length })}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Scope of Support */}
          <div className="tw:bg-white tw:border tw:border-slate-200/80 tw:rounded-2xl tw:p-6 tw:shadow-xs">
            <h3 className="tw:text-sm tw:font-extrabold tw:text-slate-900 tw:mb-4">
              {t('customerAdvisor.scopeTitle')}
            </h3>
            <div className="tw:space-y-3.5 tw:text-xs">
              <div className="tw:flex tw:items-start tw:gap-3">
                <span className="tw:w-5 tw:h-5 tw:rounded-full tw:bg-emerald-100 tw:text-emerald-800 tw:font-bold tw:flex tw:items-center tw:justify-center tw:text-[11px] tw:shrink-0 tw:mt-0.5">
                  1
                </span>
                <div>
                  <strong className="tw:text-slate-900 tw:block">{t('customerAdvisor.scope1Title')}</strong>
                  <span className="tw:text-slate-500 tw:mt-0.5 tw:block">{t('customerAdvisor.scope1Desc')}</span>
                </div>
              </div>

              <div className="tw:flex tw:items-start tw:gap-3">
                <span className="tw:w-5 tw:h-5 tw:rounded-full tw:bg-emerald-100 tw:text-emerald-800 tw:font-bold tw:flex tw:items-center tw:justify-center tw:text-[11px] tw:shrink-0 tw:mt-0.5">
                  2
                </span>
                <div>
                  <strong className="tw:text-slate-900 tw:block">{t('customerAdvisor.scope2Title')}</strong>
                  <span className="tw:text-slate-500 tw:mt-0.5 tw:block">{t('customerAdvisor.scope2Desc')}</span>
                </div>
              </div>

              <div className="tw:flex tw:items-start tw:gap-3">
                <span className="tw:w-5 tw:h-5 tw:rounded-full tw:bg-emerald-100 tw:text-emerald-800 tw:font-bold tw:flex tw:items-center tw:justify-center tw:text-[11px] tw:shrink-0 tw:mt-0.5">
                  3
                </span>
                <div>
                  <strong className="tw:text-slate-900 tw:block">{t('customerAdvisor.scope3Title')}</strong>
                  <span className="tw:text-slate-500 tw:mt-0.5 tw:block">{t('customerAdvisor.scope3Desc')}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Compliance Assurance Box */}
          <div className="tw:bg-emerald-50/70 tw:border tw:border-emerald-200/80 tw:rounded-2xl tw:p-4 tw:text-xs tw:text-emerald-950">
            <div className="tw:flex tw:items-center tw:gap-2 tw:font-bold tw:text-emerald-800 tw:mb-1">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
              <span>{t('customerAdvisor.confidentialityTitle')}</span>
            </div>
            <p className="tw:text-emerald-800/90 tw:leading-relaxed">
              {t('customerAdvisor.confidentialityBody')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
