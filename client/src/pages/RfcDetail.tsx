import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  attachmentUrl, useRfcActivity, useRfcApproval, useRfcAssign, useRfcAttachments, useRfcComment, useRfcRecord, useRfcTransition,
} from '../hooks/useChanges';
import { useUsers } from '../hooks/useMeta';
import { RfcBadge } from '../components/ReleaseBadges';
import { ApiErrors, Banner, ErrorState, Loading, PageHeader } from '../components/ui';
import { useToast } from '../components/Toast';
import { formatSnDate } from '../components/format';
import { APPROVAL_TONE, CLOSE_CODES, LIFECYCLE, NEXT_ACTION, releaseLink, stateLabel } from '../components/rfc';

type Panel = null | 'close' | 'cancel' | 'reject';

export function RfcDetail() {
  const { id = '' } = useParams();
  const toast = useToast();
  const { data: c, isLoading, error, refetch } = useRfcRecord(id);
  const activity = useRfcActivity(id);
  const attachments = useRfcAttachments(id);
  const users = useUsers();
  const transition = useRfcTransition(id);
  const approval = useRfcApproval(id);
  const assign = useRfcAssign(id);
  const comment = useRfcComment(id);

  const [panel, setPanel] = useState<Panel>(null);
  const [closeCode, setCloseCode] = useState('successful');
  const [notes, setNotes] = useState('');
  const [assignee, setAssignee] = useState('');
  const [text, setText] = useState('');
  const [internal, setInternal] = useState(false);

  useEffect(() => setAssignee(c?.assigned_to?.value ?? ''), [c?.assigned_to?.value]);
  useEffect(() => setNotes(''), [panel]);
  // Bring the opened form into view: it sits near the top of the page, the user may be scrolled down
  const panelRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (panel) panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [panel]);

  if (isLoading) return <Loading />;
  if (error || !c) return <ErrorState title="RFC not found" error={error ?? 'Not found'} onRetry={() => refetch()} />;

  const state = c.state.value;
  const type = c.type.value || 'normal';
  const open = !['3', '4'].includes(state);
  const next = c.next_state ?? null;
  const awaitingApproval = state === '-3';
  const rel = releaseLink(c.correlation_id?.value);
  const steps = LIFECYCLE[type] ?? LIFECYCLE.normal;
  const currentIdx = steps.indexOf(state);
  const busy = transition.isPending || approval.isPending;
  const actionError = transition.error ?? approval.error ?? assign.error;

  const move = (to: string, extra: { close_code?: string; close_notes?: string } = {}) =>
    transition.mutate({ to, ...extra }, {
      onSuccess: (rec) => {
        toast(`${rec.number.display_value} moved to ${rec.state.display_value}`);
        setPanel(null);
      },
    });

  const decide = (decision: 'approved' | 'rejected') =>
    approval.mutate({ decision, comment: notes }, {
      onSuccess: (rec) => {
        toast(decision === 'approved' ? `${rec.number.display_value} approved and scheduled` : `${rec.number.display_value} rejected and sent back to New`);
        setPanel(null);
      },
    });

  const post = (e: FormEvent) => {
    e.preventDefault();
    comment.mutate({ text, internal }, { onSuccess: () => { setText(''); toast(internal ? 'Work note added' : 'Comment added'); } });
  };

  const field = (f: string) => c[f]?.display_value || '';

  return (
    <div className="stack">
      <PageHeader
        crumbs={[{ label: 'RFCs', to: '/rfcs' }, { label: c.number.display_value }]}
        docTitle={c.number.display_value}
        title={c.short_description.display_value}
        subtitle={
          <span className="detail-head">
            <strong>{c.number.display_value}</strong>
            <RfcBadge state={state} label={c.state.display_value} />
            {c.approval.value && <span className={`badge badge-${APPROVAL_TONE[c.approval.value] ?? 'muted'} cap`}>Approval: {c.approval.display_value}</span>}
            <span className="badge badge-muted cap">{type}</span>
          </span>
        }
        actions={open && (
          <>
            <button className="secondary" disabled={busy} onClick={() => setPanel(panel === 'cancel' ? null : 'cancel')}>Cancel RFC</button>
            {awaitingApproval ? (
              <>
                <button className="secondary" disabled={busy} onClick={() => setPanel(panel === 'reject' ? null : 'reject')}>Reject</button>
                <button disabled={busy} onClick={() => decide('approved')}>Approve</button>
              </>
            ) : c.can_close ? (
              <>
                {next && next !== '3' && (
                  <button className="secondary" disabled={busy} onClick={() => move(next)}>{NEXT_ACTION[next] ?? `Move to ${stateLabel(next)}`}</button>
                )}
                <button disabled={busy} onClick={() => setPanel('close')}>Close RFC</button>
              </>
            ) : next ? (
              <button disabled={busy} onClick={() => move(next)}>{busy ? 'Updating…' : NEXT_ACTION[next] ?? `Move to ${stateLabel(next)}`}</button>
            ) : null}
          </>
        )}
      />

      {/* Lifecycle */}
      <section className="card">
        {state === '4' ? (
          <Banner tone="warn"><div><strong>Canceled.</strong> {field('close_notes')}</div></Banner>
        ) : (
          <ol className="steps" aria-label="RFC lifecycle" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
            {steps.map((s, i) => (
              <li key={s} className={`${i < currentIdx || state === '3' ? 'done' : ''} ${i === currentIdx && state !== '3' ? 'current' : ''}`}>
                <span className="dot">{i < currentIdx || state === '3' ? '✓' : i + 1}</span>
                <span className="label">{stateLabel(s)}</span>
                <span className="desc">{i === currentIdx && state !== '3' ? (s === '-3' ? 'Waiting for approval' : s === '-1' ? 'Current · can close' : 'Current') : s === '3' && state === '3' ? CLOSE_CODES.find((o) => o.value === c.close_code?.value)?.label ?? field('close_code') : ''}</span>
              </li>
            ))}
          </ol>
        )}
        {awaitingApproval && open && panel !== 'reject' && (
          <div style={{ marginTop: '1rem' }}>
            <Banner tone="info">This RFC is waiting for approval. Approving schedules it; rejecting sends it back to New.</Banner>
          </div>
        )}
      </section>

      {panel === 'reject' && (
        <form ref={panelRef} className="card form" style={{ borderColor: 'var(--danger)' }} onSubmit={(e) => (e.preventDefault(), decide('rejected'))}>
          <h3>Reject {c.number.display_value}</h3>
          <label className="required"><span>Reason</span>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} required autoFocus placeholder="Why is this change rejected?" />
          </label>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => setPanel(null)}>Back</button>
            <button disabled={busy}>Reject RFC</button>
          </div>
        </form>
      )}
      {panel === 'close' && (
        <form ref={panelRef} className="card form" style={{ borderColor: 'var(--accent)' }} onSubmit={(e) => (e.preventDefault(), move('3', { close_code: closeCode, close_notes: notes }))}>
          <div>
            <h3>Close {c.number.display_value}</h3>
            {state === '-1' && <p className="muted small">Closing from Implement skips Review.</p>}
          </div>
          <div className="row two">
            <label className="required"><span>Close code</span>
              <select value={closeCode} onChange={(e) => setCloseCode(e.target.value)}>
                {CLOSE_CODES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
          </div>
          <label className="required"><span>Close notes</span>
            <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} required autoFocus placeholder="Outcome of the change, issues found, follow-ups" />
          </label>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => setPanel(null)}>Back</button>
            <button disabled={busy}>Close RFC</button>
          </div>
        </form>
      )}
      {panel === 'cancel' && (
        <form ref={panelRef} className="card form" style={{ borderColor: 'var(--danger)' }} onSubmit={(e) => (e.preventDefault(), move('4', { close_notes: notes }))}>
          <h3>Cancel {c.number.display_value}</h3>
          <label className="required"><span>Reason</span>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} required autoFocus placeholder="Why is this change no longer needed?" />
          </label>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => setPanel(null)}>Back</button>
            <button className="danger" disabled={busy}>Cancel RFC</button>
          </div>
        </form>
      )}
      {actionError && <ApiErrors error={actionError} />}

      <div className="two-col">
        <section className="card">
          <h3>Details</h3>
          <dl className="grid">
            {rel && (<><dt>Release</dt><dd><Link to={rel.to}>{rel.appId} v{rel.version}</Link></dd></>)}
            <dt>Type · Risk · Impact</dt><dd className="cap">{field('type')} · {field('risk')} · {field('impact')}</dd>
            <dt>Planned</dt><dd>{formatSnDate(c.start_date?.value) || '—'} → {formatSnDate(c.end_date?.value) || '—'}</dd>
            <dt>Assignment group</dt><dd>{field('assignment_group') || '—'}</dd>
            <dt>Assigned to</dt>
            <dd>
              {open ? (
                <span style={{ display: 'flex', gap: '.5rem' }}>
                  <select aria-label="Assigned to" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                    <option value="">Unassigned</option>
                    {users.data?.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
                  </select>
                  <button className="secondary small" disabled={assign.isPending || assignee === (c.assigned_to?.value ?? '')}
                    onClick={() => assign.mutate({ assigned_to: assignee }, { onSuccess: () => toast('Assignment updated') })}>Save</button>
                </span>
              ) : field('assigned_to') || '—'}
            </dd>
            <dt>Requested by</dt><dd>{field('requested_by') || '—'}</dd>
            <dt>Opened</dt><dd>{formatSnDate(c.sys_created_on?.value)}</dd>
            <dt>Updated</dt><dd>{formatSnDate(c.sys_updated_on?.value)}</dd>
            {state === '3' && (<><dt>Outcome</dt><dd>{CLOSE_CODES.find((o) => o.value === c.close_code?.value)?.label ?? field('close_code')}: {field('close_notes')}</dd></>)}
          </dl>
        </section>

        <section className="card">
          <h3>Plans</h3>
          <dl className="grid">
            <dt>Justification</dt><dd className="pre">{field('justification') || '—'}</dd>
            <dt>Implementation</dt><dd className="pre">{field('implementation_plan') || '—'}</dd>
            <dt>Test plan</dt><dd className="pre">{field('test_plan') || '—'}</dd>
            <dt>Backout plan</dt><dd className="pre">{field('backout_plan') || '—'}</dd>
          </dl>
        </section>
      </div>

      <section className="card">
        <h3>Description</h3>
        <p className="pre">{field('description') || <span className="muted">No description.</span>}</p>
      </section>

      <section className="card">
        <div className="section-head">
          <h3>Attachments</h3>
          <span className="muted small">{attachments.data?.length ?? 0} file(s)</span>
        </div>
        {attachments.isLoading ? <Loading /> : attachments.data?.length ? (
          <div className="thumbs">
            {attachments.data.map((a) => (
              <figure key={a.sys_id}>
                <a href={attachmentUrl(id, a.sys_id)} target="_blank" rel="noreferrer" title="Open full size">
                  {a.content_type.startsWith('image/')
                    ? <img src={attachmentUrl(id, a.sys_id)} alt={a.file_name} loading="lazy" />
                    : <div className="state" style={{ height: 100, padding: 0 }}>📄</div>}
                </a>
                <figcaption>
                  <span className="ellipsis" title={a.file_name}>{a.file_name}</span>
                  <span className="muted small">{Math.max(1, Math.round(a.size_bytes / 1024))} KB</span>
                </figcaption>
              </figure>
            ))}
          </div>
        ) : <p className="muted">No attachments.</p>}
      </section>

      <section className="card">
        <h3>Activity</h3>
        {open && (
          <form className="form" onSubmit={post}>
            <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} required
              placeholder={internal ? 'Work note (internal)' : 'Comment (visible to the requester)'} />
            <div className="actions">
              <label className="check"><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> Work note</label>
              <button disabled={comment.isPending}>Post</button>
            </div>
          </form>
        )}
        <ul className="activity">
          {activity.data?.map((j) => (
            <li key={j.sys_id.value} className={j.element.value}>
              <div className="muted small">
                {formatSnDate(j.sys_created_on.value)} · {j.sys_created_by.display_value} · {j.element.value === 'work_notes' ? 'Work note' : 'Comment'}
              </div>
              <div className="pre">{j.value.display_value}</div>
            </li>
          ))}
          {activity.data?.length === 0 && <li className="muted" style={{ borderLeft: 'none' }}>No activity yet.</li>}
        </ul>
      </section>
    </div>
  );
}
