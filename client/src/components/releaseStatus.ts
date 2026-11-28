import type { ApprovalSummary, EvidenceCounts, ReleaseWindow } from '../api/types';

export type NextStep = { label: string; tone: 'ok' | 'warn' | 'info' | 'muted' | 'danger' };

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
  // The RFC's outcome decides before the calendar does
  if (r.rfcState === '3') return { label: 'None', tone: 'muted' }; // closed: nothing left to do
  if (r.rfcState === '4') return { label: 'Canceled', tone: 'danger' };
  if (r.window === 'completed') {
    // An RFC still open after its window means someone has to close or cancel it
    if (r.requestForChange && r.rfcState) return { label: 'Window passed: close or cancel the RFC', tone: 'warn' };
    return { label: 'Completed', tone: 'ok' };
  }
  const missing = [!r.evidence.dev && 'DEV', !r.evidence.qa && 'QA'].filter(Boolean);
  if (r.needsRfc && !r.requestForChange) {
    if (missing.length) return { label: `Upload ${missing.join(' & ')} evidence`, tone: 'warn' };
    return { label: 'Raise RFC', tone: 'warn' };
  }
  if (r.requestForChange) {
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

export type DeployStatus = { label: string; tone: 'ok' | 'warn' | 'danger' | 'info' | 'muted'; hint: string };

/**
 * Whether a release reached production. Green only when its RFC was closed as Successful;
 * releases without an RFC (no prod) can't be confirmed, so they never show as deployed.
 */
export function deployStatus(r: {
  needsRfc: boolean;
  requestForChange: string;
  rfc?: { state: string; closeCode: string } | null;
  window: ReleaseWindow['status'];
}): DeployStatus {
  const st = r.rfc?.state;
  if (r.needsRfc && r.requestForChange && r.rfc) {
    if (st === '3') {
      if (r.rfc.closeCode === 'successful') return { label: 'Deployed', tone: 'ok', hint: 'RFC closed as Successful' };
      if (r.rfc.closeCode === 'successful_issues') return { label: 'Deployed with issues', tone: 'warn', hint: 'RFC closed as Successful with issues' };
      if (r.rfc.closeCode === 'unsuccessful') return { label: 'Not deployed', tone: 'danger', hint: 'RFC closed as Unsuccessful' };
      return { label: 'RFC closed', tone: 'muted', hint: 'Closed without an outcome' };
    }
    if (st === '4') return { label: 'Canceled', tone: 'muted', hint: 'RFC canceled' };
    if (st === '0') return { label: 'Implemented', tone: 'info', hint: 'RFC in review; close it to confirm' };
    if (st === '-1') return { label: 'Deploying', tone: 'info', hint: 'RFC in Implement' };
    return { label: 'Not deployed', tone: 'muted', hint: 'Not deployed yet' };
  }
  if (!r.needsRfc) {
    if (r.window === 'in_progress') return { label: 'Deploying', tone: 'info', hint: 'Release window open' };
    if (r.window === 'completed') return { label: 'Window passed', tone: 'muted', hint: 'No RFC to confirm the deployment' };
  }
  return { label: 'Not deployed', tone: 'muted', hint: r.needsRfc ? 'RFC not raised yet' : 'Window not started' };
}
