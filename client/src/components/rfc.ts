/** ServiceNow change_request lifecycle, shared by the RFC pages. */
export const RFC_STATES = [
  { value: '-5', label: 'New' },
  { value: '-4', label: 'Assess' },
  { value: '-3', label: 'Authorize' },
  { value: '-2', label: 'Scheduled' },
  { value: '-1', label: 'Implement' },
  { value: '0', label: 'Review' },
  { value: '3', label: 'Closed' },
  { value: '4', label: 'Canceled' },
] as const;

export const stateLabel = (v: string) => RFC_STATES.find((s) => s.value === v)?.label ?? v;

/** States each change type passes through, in order. */
export const LIFECYCLE: Record<string, string[]> = {
  normal: ['-5', '-4', '-3', '-2', '-1', '0', '3'],
  emergency: ['-5', '-3', '-2', '-1', '0', '3'],
  standard: ['-5', '-3', '-2', '-1', '0', '3'],
};

export const NEXT_ACTION: Record<string, string> = {
  '-4': 'Start assessment',
  '-3': 'Request approval',
  '-2': 'Schedule',
  '-1': 'Start implementation',
  '0': 'Move to review',
  '3': 'Close RFC',
};

export const CLOSE_CODES = [
  { value: 'successful', label: 'Successful' },
  { value: 'successful_issues', label: 'Successful with issues' },
  { value: 'unsuccessful', label: 'Unsuccessful' },
];

export const APPROVAL_TONE: Record<string, string> = { approved: 'ok', rejected: 'danger', requested: 'warn' };

/** "rpaas:<app-id>:<version>" → link to the release page */
export function releaseLink(correlationId?: string) {
  const m = /^rpaas:([a-z0-9-]+):(.+)$/.exec(correlationId ?? '');
  return m ? { appId: m[1], version: m[2], to: `/${m[1]}/release/v${m[2]}` } : null;
}
