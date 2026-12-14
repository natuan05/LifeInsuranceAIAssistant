'use client';

import type { TicketHandoff } from '@/lib/ticket-api';
import { useLanguage } from './language-provider';

// Six-group summary proposed by the AI assistant (I07). Customer statements stay apart from verified findings, and
// each finding lists the sources Core validated; a Core result that Core did not re-check is labelled as such.
const groups = [
  ['customer_statements', 'handoffSummary.customerStatements'],
  ['attempted_steps', 'handoffSummary.attemptedSteps'],
  ['pending_issues', 'handoffSummary.pendingIssues'],
] as const;

export function TicketHandoffSummary({ handoff }: { handoff: TicketHandoff | null | undefined }) {
  const { t } = useLanguage();
  if (!handoff) return null;
  const { summary } = handoff;
  const sources = new Map(handoff.sources.map(source => [source.ref, source]));
  const label = (ref: string) => {
    const source = sources.get(ref);
    if (!source) return t('handoffSummary.sourceUnavailable');
    if (source.kind === 'CORE_RESULT') return t('handoffSummary.coreResultLabel');
    const positions = source.pageVerified === true && source.page !== null ? [t('transcript.pageShort', { page: source.page })] : [];
    if (source.clause) positions.push(source.clause);
    return [source.title, ...positions].join(' · ');
  };
  const empty = <p className="tw:text-slate-400">{t('handoffSummary.noneRecorded')}</p>;
  return <section aria-label={t('handoffSummary.ariaLabel')} className="tw:space-y-3 tw:rounded-xl tw:border tw:border-indigo-200/80 tw:bg-indigo-50/30 tw:p-3 tw:text-xs tw:leading-relaxed tw:text-slate-700">
    <h4 className="tw:text-xs tw:font-bold tw:uppercase tw:tracking-wider tw:text-indigo-900">{t('handoffSummary.heading')}</h4>
    <div><h5 className="tw:font-semibold tw:text-slate-800">{t('handoffSummary.request')}</h5><p className="tw:whitespace-pre-wrap tw:break-words">{summary.request}</p></div>
    <div><h5 className="tw:font-semibold tw:text-slate-800">{t('handoffSummary.context')}</h5>{summary.context ? <p className="tw:whitespace-pre-wrap tw:break-words">{summary.context}</p> : empty}</div>
    <div>
      <h5 className="tw:font-semibold tw:text-slate-800">{t('handoffSummary.verifiedFindings')}</h5>
      {summary.verified_findings.length ? <ul className="tw:list-disc tw:space-y-1 tw:pl-4">
        {summary.verified_findings.map((finding, index) => <li key={index} className="tw:break-words">
          {finding.text}
          <span className="tw:mt-0.5 tw:block tw:text-[10px] tw:text-blue-700">{finding.source_refs.map(label).join(' · ')}</span>
        </li>)}
      </ul> : empty}
    </div>
    {groups.map(([key, titleKey]) => <div key={key}>
      <h5 className="tw:font-semibold tw:text-slate-800">{t(titleKey)}</h5>
      {summary[key].length ? <ul className="tw:list-disc tw:pl-4">{summary[key].map((item, index) => <li key={index} className="tw:break-words">{item}</li>)}</ul> : empty}
    </div>)}
  </section>;
}
