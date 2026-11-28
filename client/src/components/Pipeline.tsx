import type { ReleaseRow } from '../api/types';

export type StageStatus = 'done' | 'current' | 'warn' | 'fail' | 'todo' | 'skip';
export type Stage = { label: string; status: StageStatus; hint: string };

/** Five-stage progress of a release: Evidence → RFC → Approval → Deploy → Closed. */
export function releaseStages(r: ReleaseRow): Stage[] {
  const st = r.rfc?.state;
  const appr = r.rfc?.approvals;
  const ev = r.evidence.dev > 0 && r.evidence.qa > 0;
  const stages: Stage[] = [
    { label: 'Evidence', status: ev ? 'done' : 'todo', hint: ev ? 'DEV and QA uploaded' : `Missing ${[!r.evidence.dev && 'DEV', !r.evidence.qa && 'QA'].filter(Boolean).join(' & ')}` },
    !r.needsRfc
      ? { label: 'RFC', status: 'skip', hint: 'Not required (no prod)' }
      : { label: 'RFC', status: r.requestForChange ? 'done' : 'todo', hint: r.requestForChange || 'Not raised' },
    !r.needsRfc
      ? { label: 'Approval', status: 'skip', hint: 'Not required' }
      : !r.requestForChange
        ? { label: 'Approval', status: 'todo', hint: 'After the RFC is raised' }
        : appr?.status === 'approved' || (st && ['-2', '-1', '0', '3'].includes(st) && appr?.status !== 'rejected')
          ? { label: 'Approval', status: 'done', hint: appr?.total ? `Approved ${appr.approved}/${appr.total}` : 'Approved' }
          : appr?.status === 'rejected'
            ? { label: 'Approval', status: 'fail', hint: `Rejected${appr.rejectedBy ? ` by ${appr.rejectedBy}` : ''}` }
            : st === '-3'
              ? { label: 'Approval', status: 'warn', hint: appr?.total ? `${appr.approved} of ${appr.total} approved` : 'Waiting' }
              : { label: 'Approval', status: 'todo', hint: 'Not requested' },
    r.needsRfc
      ? st === '0' || st === '3' ? { label: 'Deploy', status: 'done', hint: 'Implemented' }
        : st === '-1' ? { label: 'Deploy', status: 'current', hint: 'Implementing now' }
        : st === '4' ? { label: 'Deploy', status: 'fail', hint: 'RFC canceled' }
        : { label: 'Deploy', status: 'todo', hint: 'In the release window' }
      : r.releaseWindow.status === 'completed' ? { label: 'Deploy', status: 'done', hint: 'Window closed' }
        : r.releaseWindow.status === 'in_progress' ? { label: 'Deploy', status: 'current', hint: 'Window open now' }
        : { label: 'Deploy', status: 'todo', hint: 'In the release window' },
    !r.needsRfc
      ? { label: 'Closed', status: 'skip', hint: 'No RFC' }
      : st === '3' ? { label: 'Closed', status: 'done', hint: 'RFC closed' }
        : st === '4' ? { label: 'Closed', status: 'fail', hint: 'RFC canceled' }
        : { label: 'Closed', status: 'todo', hint: 'RFC open' },
  ];
  // The first stage that still needs doing is the current one
  const next = stages.find((s) => s.status !== 'done' && s.status !== 'skip');
  if (next && next.status === 'todo') next.status = 'current';
  return stages;
}

const ICON: Record<StageStatus, string> = { done: '✓', current: '', warn: '!', fail: '✕', todo: '', skip: '–' };

export function Pipeline({ stages }: { stages: Stage[] }) {
  return (
    <ol className="pipeline" aria-label="Release progress">
      {stages.map((s) => (
        <li key={s.label} className={`p-${s.status}`} title={`${s.label}: ${s.hint}`}>
          <span className="p-dot" aria-hidden>{ICON[s.status]}</span>
          <span className="p-label">{s.label}</span>
        </li>
      ))}
    </ol>
  );
}
