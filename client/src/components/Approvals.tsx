import { useState } from 'react';
import type { Approval, ApprovalSummary } from '../api/types';
import { useMe } from '../hooks/useAuth';
import { useRfcApproval } from '../hooks/useChanges';
import { useToast } from './Toast';
import { ApiErrors } from './ui';
import { formatSnDate } from './format';

const STATE_BADGE: Record<Approval['state'], [string, string]> = {
  requested: ['Pending', 'warn'],
  approved: ['Approved', 'ok'],
  rejected: ['Rejected', 'danger'],
  not_required: ['No longer required', 'muted'],
};

/** Short status for tables: "Approved 2/2", "Pending 1/2", "Rejected" */
export function ApprovalBadge({ summary }: { summary?: ApprovalSummary | null }) {
  if (!summary || summary.status === 'none') return <span className="muted small">—</span>;
  if (summary.status === 'approved') return <span className="badge badge-ok">Approved {summary.approved}/{summary.total}</span>;
  if (summary.status === 'rejected') return <span className="badge badge-danger" title={summary.rejectedBy ? `Rejected by ${summary.rejectedBy}` : undefined}>Rejected</span>;
  return <span className="badge badge-warn">Pending {summary.approved}/{summary.total}</span>;
}

/**
 * Approvers of an RFC with their decisions. The signed-in approver gets Approve / Reject (with a comment)
 * while the RFC waits for approval. RFCs without approval records fall back to a single approve/reject.
 */
export function ApprovalsPanel(props: { changeId: string; number: string; awaiting: boolean; approvals: Approval[]; summary?: ApprovalSummary }) {
  const { changeId, number, awaiting, approvals, summary } = props;
  const me = useMe();
  const toast = useToast();
  const decide = useRfcApproval(changeId);
  const [comment, setComment] = useState('');

  const mine = approvals.find((a) => a.approver.sys_id === me.data?.snUserSysId);
  const canDecide = awaiting && (approvals.length === 0 || mine?.state === 'requested');

  const submit = (decision: 'approved' | 'rejected') =>
    decide.mutate({ decision, comment: comment.trim() }, {
      onSuccess: (rec) => {
        setComment('');
        const s = rec.approval_summary;
        toast(
          decision === 'rejected' ? `${number} rejected and sent back to New`
            : s?.status === 'approved' ? `${number} approved by all approvers and scheduled`
            : s && s.total ? `Approved: ${s.approved} of ${s.total} approvals` : `${number} approved and scheduled`,
        );
      },
    });

  return (
    <div className="approvals">
      {approvals.length > 0 ? (
        <ul className="approver-list">
          {approvals.map((a) => {
            const [label, tone] = STATE_BADGE[a.state] ?? [a.state, 'muted'];
            const isMe = a.approver.sys_id === me.data?.snUserSysId;
            return (
              <li key={a.sys_id}>
                <span className="avatar" aria-hidden>{a.approver.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('')}</span>
                <div className="who">
                  <strong>{a.approver.name}</strong>{isMe && <span className="muted small"> (you)</span>}
                  {a.comment && <div className="small pre">“{a.comment}”</div>}
                  {a.decided_on && <div className="muted small">{formatSnDate(a.decided_on)}</div>}
                </div>
                <span className={`badge badge-${tone}`}>{label}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="muted small">This RFC has no approval records; any signed-in user can approve or reject it.</p>
      )}

      {awaiting && approvals.length > 0 && !canDecide && (
        <p className="muted small">
          {mine ? `You have ${mine.state === 'approved' ? 'approved' : mine.state} this RFC.` : 'Waiting for the approvers above.'}
          {summary && ` ${summary.approved} of ${summary.total} approved.`}
        </p>
      )}

      {canDecide && (
        <div className="form decide">
          <label>
            <span>Your decision{mine ? '' : ''}</span>
            <textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)}
              placeholder="Comment (required to reject, optional to approve)" />
          </label>
          <ApiErrors error={decide.error} />
          <div className="actions">
            <button className="danger" disabled={decide.isPending || !comment.trim()} title={!comment.trim() ? 'Add a comment to reject' : undefined}
              onClick={() => submit('rejected')}>Reject</button>
            <button disabled={decide.isPending} onClick={() => submit('approved')}>{decide.isPending ? 'Saving…' : 'Approve'}</button>
          </div>
        </div>
      )}
    </div>
  );
}
