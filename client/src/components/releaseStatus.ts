import type { ApprovalSummary, EvidenceCounts, ReleaseWindow } from '../api/types';

export type NextStep = { label: string; tone: 'ok' | 'warn' | 'info' | 'muted' };

/** What needs to happen next for a release: evidence → RFC → approval → release window. */
export function nextStep(r: {
  needsRfc: boolean;
  evidence: EvidenceCounts;
  requestForChange: string;
  rfcStateLabel?: string;
  rfcState?: string;
  approvals?: ApprovalSummary;
  window: ReleaseWindow['status'];
}): NextStep {
  // A closed RFC means the change is done: nothing left to do for this release
  if (r.rfcState === '3') return { label: 'None', tone: 'muted' };
  if (r.window === 'completed') return { label: 'Completed', tone: 'ok' };
  const missing = [!r.evidence.dev && 'DEV', !r.evidence.qa && 'QA'].filter(Boolean);
  if (r.needsRfc && !r.requestForChange) {
    if (missing.length) return { label: `Upload ${missing.join(' & ')} evidence`, tone: 'warn' };
    return { label: 'Raise RFC', tone: 'warn' };
  }
  if (r.requestForChange) {
    if (r.rfcState === '4') return { label: 'RFC canceled', tone: 'warn' };
    if (r.rfcState === '-3') {
      const a = r.approvals;
      return { label: a && a.total ? `Awaiting approval ${a.approved}/${a.total}` : 'Awaiting approval', tone: 'info' };
    }
    if (r.approvals?.status === 'rejected' && r.rfcState === '-5') return { label: 'RFC rejected', tone: 'warn' };
    if (r.rfcState === '-2' || r.rfcState === '-1') {
      return { label: r.window === 'in_progress' ? 'Deploying now' : 'Ready to deploy', tone: 'ok' };
    }
    return { label: `RFC: ${r.rfcStateLabel ?? 'pending'}`, tone: 'info' };
  }
  if (missing.length) return { label: `Upload ${missing.join(' & ')} evidence`, tone: 'warn' };
  return { label: r.window === 'in_progress' ? 'Deploying now' : 'Ready to deploy', tone: 'ok' };
}
