import { FormEvent, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  useActivity, useChoices, useClose, useComment, useIncident, useReopen, useResolve, useUpdateIncident,
} from '../hooks/useIncidents';
import { PriorityBadge, StateBadge } from '../components/StateBadge';
import { ErrorState, Loading, PageHeader } from '../components/ui';
import { formatSnDate } from '../components/format';

export function IncidentDetail() {
  const { id = '' } = useParams();
  const { data: inc, isLoading, error } = useIncident(id);
  const activity = useActivity(id);
  const update = useUpdateIncident(id);
  const comment = useComment(id);
  const resolve = useResolve(id);
  const close = useClose(id);
  const reopen = useReopen(id);
  const closeCodes = useChoices('incident', 'close_code');
  const [text, setText] = useState('');
  const [internal, setInternal] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [res, setRes] = useState({ close_code: '', close_notes: '' });

  if (isLoading) return <Loading />;
  if (error || !inc) return <ErrorState title="Incident not found" error={error ?? 'Not found'} />;

  const state = inc.state.value;
  const readOnly = state === '7' || state === '8';
  const anyError = update.error ?? comment.error ?? resolve.error ?? close.error ?? reopen.error;

  const post = (e: FormEvent) => {
    e.preventDefault();
    comment.mutate({ text, internal }, { onSuccess: () => setText('') });
  };

  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Incidents', to: '/incidents' }, { label: inc.number.display_value }]}
        docTitle={inc.number.display_value}
        title={inc.short_description.display_value}
        subtitle={<span className="detail-head">{inc.number.display_value} <StateBadge field={inc.state} /> <PriorityBadge field={inc.priority} /></span>}
      />
      <div className="stack">
      <div className="card">
        <p className="pre">{inc.description?.display_value || <span className="muted">No description.</span>}</p>
        <dl className="grid" style={{ marginTop: '1rem' }}>
          <dt>Caller</dt><dd>{inc.caller_id?.display_value || '—'}</dd>
          <dt>Category</dt><dd>{inc.category?.display_value || '—'}</dd>
          <dt>Impact / Urgency</dt><dd>{inc.impact?.display_value} / {inc.urgency?.display_value}</dd>
          <dt>Assignment group</dt><dd>{inc.assignment_group?.display_value || '—'}</dd>
          <dt>Assigned to</dt><dd>{inc.assigned_to?.display_value || '—'}</dd>
          <dt>Opened</dt><dd>{formatSnDate(inc.sys_created_on?.value)}</dd>
          <dt>Updated</dt><dd>{formatSnDate(inc.sys_updated_on?.value)}</dd>
          {inc.close_code?.value && (<><dt>Resolution</dt><dd>{inc.close_code.display_value}: {inc.close_notes?.display_value}</dd></>)}
        </dl>

        <div className="actions left">
          {state === '1' && <button onClick={() => update.mutate({ state: '2' })}>Start work</button>}
          {state === '2' && <button className="secondary" onClick={() => update.mutate({ state: '3' })}>Put on hold</button>}
          {state === '3' && <button onClick={() => update.mutate({ state: '2' })}>Resume</button>}
          {['1', '2', '3'].includes(state) && <button onClick={() => setResolving(true)}>Resolve</button>}
          {state === '6' && <button className="secondary" onClick={() => reopen.mutate({})}>Reopen</button>}
          {state === '6' && <button onClick={() => close.mutate({})}>Close</button>}
        </div>

        {resolving && (
          <form className="form inset" onSubmit={(e) => (e.preventDefault(), resolve.mutate(res, { onSuccess: () => setResolving(false) }))}>
            <label>Resolution code
              <select value={res.close_code} onChange={(e) => setRes({ ...res, close_code: e.target.value })} required>
                <option value="">Select…</option>
                {closeCodes.data?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </label>
            <label>Resolution notes
              <textarea rows={3} value={res.close_notes} onChange={(e) => setRes({ ...res, close_notes: e.target.value })} required />
            </label>
            <div className="actions">
              <button type="button" className="secondary" onClick={() => setResolving(false)}>Cancel</button>
              <button disabled={resolve.isPending}>Resolve incident</button>
            </div>
          </form>
        )}
        {anyError && <p className="error">{anyError.message}</p>}
      </div>

      <div className="card">
        <h3>Activity</h3>
        {!readOnly && (
          <form className="form" onSubmit={post}>
            <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={internal ? 'Work note (internal)' : 'Comment (visible to caller)'} required />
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
          {activity.data?.length === 0 && <li className="muted">No activity yet.</li>}
        </ul>
      </div>
      </div>
    </>
  );
}
