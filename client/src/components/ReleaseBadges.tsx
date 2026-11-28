import type { ReleaseWindow } from '../api/types';
import { WINDOW_LABEL } from './format';

export function WindowBadge({ status }: { status: ReleaseWindow['status'] }) {
  return <span className={`badge badge-window-${status}`}>{WINDOW_LABEL[status]}</span>;
}

// ServiceNow change_request states: -5 New, -4 Assess, -3 Authorize, -2 Scheduled, -1 Implement, 0 Review, 3 Closed, 4 Canceled
const RFC_TONE: Record<string, string> = { '-5': 'new', '-4': 'hold', '-3': 'hold', '-2': 'new', '-1': 'progress', '0': 'progress', '3': 'resolved', '4': 'closed' };

export function RfcBadge({ state, label }: { state?: string; label?: string }) {
  if (!state) return <span className="muted">Not raised</span>;
  return <span className={`badge badge-${RFC_TONE[state] ?? 'new'}`}>{label ?? state}</span>;
}
