import { FormEvent, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { HttpError } from '../api/http';
import type { ReleaseDetail } from '../api/types';
import { useCreateRfc, useRelease, useRfc } from '../hooks/useApplications';
import { useChoices } from '../hooks/useMeta';
import { RfcBadge, WindowBadge } from '../components/ReleaseBadges';
import { EvidenceSection } from '../components/EvidenceSection';
import { ApiErrors, ErrorState, Loading, PageHeader } from '../components/ui';
import { useToast } from '../components/Toast';
import { CLOSE_CODES } from '../components/rfc';
import { formatDate, formatDuration, formatInZone, formatLocal, formatRelative, formatSnDate, localZone } from '../components/format';

export function ReleasePage() {
  const { appId = '', version: rawVersion = '' } = useParams();
  const nav = useNavigate();
  const version = rawVersion.replace(/^v/i, '');
  const { data: app, isLoading, error, refetch } = useRelease(appId, version);
  const rfc = useRfc(appId, version, !!app?.release.requestForChange);
  const [raising, setRaising] = useState(false);

  if (isLoading) return <Loading />;
  if (error || !app) {
    const available: string[] | undefined = error instanceof HttpError ? (error.body as any)?.availableReleases : undefined;
    return (
      <div className="card state">
        <h3>Release not found</h3>
        <p>{error?.message}</p>
        {available?.length ? (
          <p>Available releases: {available.map((v) => <Link key={v} className="tag" to={`/${appId}/release/v${v}`}>v{v}</Link>)}</p>
        ) : null}
        {error instanceof HttpError && error.status === 404 ? <Link to="/applications">All applications</Link> : <button className="secondary" onClick={() => refetch()}>Try again</button>}
      </div>
    );
  }

  const r = app.release;
  const w = r.releaseWindow;
  const ev = { dev: r.evidence.dev.length, qa: r.evidence.qa.length };
  const missing = (['dev', 'qa'] as const).filter((k) => !ev[k]).map((k) => k.toUpperCase());
  const canRaise = app.needsRfc && !r.requestForChange && missing.length === 0;

  const rfcState: string | undefined = rfc.data?.state?.value;
  const windowDesc = w.status === 'completed' ? 'Window closed' : w.status === 'in_progress' ? `Window ends ${formatRelative(w.endUtc)}` : `Window starts ${formatRelative(w.startUtc)}`;

  /** Deployment follows the RFC's implementation state when there is one, otherwise the release window. */
  function deploymentStep() {
    const label = 'Deployment';
    if (!app!.needsRfc || !r.requestForChange) return { label, desc: windowDesc, done: w.status === 'completed' };
    switch (rfcState) {
      case '-5': case '-4': case '-3': return { label, desc: `Waiting for RFC approval · ${windowDesc}`, done: false };
      case '-2': return { label, desc: `RFC scheduled · ${windowDesc}`, done: false };
      case '-1': return { label, desc: 'RFC: implementing now', done: false };
      case '0': return { label, desc: 'Implemented · RFC in review', done: true };
      case '3': return { label, desc: 'Implemented', done: true };
      case '4': return { label, desc: 'RFC canceled: not deployed', done: false };
      default: return { label, desc: windowDesc, done: false };
    }
  }

  const steps = [
    { label: 'Release created', desc: `Planned ${formatDate(r.plannedDate)}`, done: true },
    { label: 'DEV evidence', desc: ev.dev ? `${ev.dev} image${ev.dev > 1 ? 's' : ''}` : 'Upload screenshots', done: ev.dev > 0 },
    { label: 'QA evidence', desc: ev.qa ? `${ev.qa} image${ev.qa > 1 ? 's' : ''}` : 'Upload screenshots', done: ev.qa > 0 },
    app.needsRfc
      ? { label: 'RFC raised', desc: r.requestForChange ? `${r.requestForChange} · ${rfc.data?.state?.display_value ?? '…'}` : 'Needs both evidence sections', done: !!r.requestForChange }
      : { label: 'RFC', desc: 'Not required (no prod)', done: true, skipped: true },
    deploymentStep(),
    !app.needsRfc
      ? { label: 'RFC closed', desc: 'Not required (no prod)', done: true, skipped: true }
      : !r.requestForChange
        ? { label: 'RFC closed', desc: 'RFC not raised yet', done: false }
        : rfcState === '3'
          ? { label: 'RFC closed', desc: CLOSE_CODES.find((o) => o.value === rfc.data?.close_code?.value)?.label ?? 'Closed', done: true }
          : rfcState === '4'
            ? { label: 'RFC closed', desc: 'RFC canceled', done: false }
            : { label: 'RFC closed', desc: rfcState ? `Open · ${rfc.data?.state?.display_value}` : '…', done: false },
  ];
  const current = steps.findIndex((s) => !s.done);

  return (
    <div className="stack">
      <PageHeader
        crumbs={[{ label: 'Applications', to: '/applications' }, { label: app.name, to: `/applications/${app.id}` }, { label: `v${r.version}` }]}
        docTitle={`${app.name} v${r.version}`}
        title={<>{app.name} <span style={{ color: 'var(--accent)' }}>v{r.version}</span></>}
        subtitle={app.description}
        actions={
          <>
            {app.releases.length > 1 && (
              <select aria-label="Switch release" value={r.version} onChange={(e) => nav(`/${app.id}/release/v${e.target.value}`)} style={{ width: 'auto' }}>
                {app.releases.map((v) => <option key={v} value={v}>v{v}</option>)}
              </select>
            )}
            {app.needsRfc && !r.requestForChange && (
              <button onClick={() => setRaising(true)} disabled={!canRaise} title={missing.length ? `Upload ${missing.join(' and ')} evidence first` : undefined}>
                Raise RFC
              </button>
            )}
          </>
        }
      />

      <section className="card hero">
        <ol className="steps" aria-label="Release progress">
          {steps.map((s, i) => (
            <li key={s.label} className={`${s.done ? 'done' : ''} ${i === current ? 'current' : ''} ${'skipped' in s && s.skipped ? 'skipped' : ''}`}>
              <span className="dot">{s.done ? '✓' : i + 1}</span>
              <span className="label">{s.label}</span>
              <span className="desc">{s.desc}</span>
            </li>
          ))}
        </ol>
        <div className="facts">
          <div><span className="muted small">Planned date</span><strong>{formatDate(r.plannedDate)}</strong></div>
          <div><span className="muted small">Current → release</span><strong>v{app.version} → v{r.version}</strong></div>
          <div><span className="muted small">Rollback to</span><strong>v{r.rollbackVersion}</strong></div>
          <div><span className="muted small">Request for Change</span>
            <strong>{r.requestForChange || <span className="muted">{app.needsRfc ? 'Not raised' : 'Not required'}</span>}</strong>
          </div>
        </div>
      </section>

      {raising && canRaise && <RaiseRfc app={app} onDone={() => setRaising(false)} />}

      <div className="two-col">
        {(['dev', 'qa'] as const).map((kind) => (
          <EvidenceSection key={kind} appId={app.id} version={r.version} kind={kind} items={r.evidence[kind]}
            locked={!!r.requestForChange} required={app.needsRfc} />
        ))}
      </div>

      {app.needsRfc && (
        <section className="card">
          <div className="section-head">
            <h3>Request for Change</h3>
            {r.requestForChange && (
              <span className="detail-head">
                <RfcBadge state={rfc.data?.state?.value} label={rfc.data?.state?.display_value} />
                {rfc.data && <Link className="button secondary small" to={`/rfcs/${rfc.data.sys_id.value}`}>Manage RFC →</Link>}
              </span>
            )}
          </div>
          {r.requestForChange ? (
            rfc.isLoading ? <Loading label="Loading from ServiceNow…" />
            : rfc.error ? <ErrorState error={rfc.error} onRetry={() => rfc.refetch()} />
            : rfc.data ? (
              <dl className="grid">
                <dt>Number</dt><dd><strong>{rfc.data.number.display_value}</strong></dd>
                <dt>Summary</dt><dd>{rfc.data.short_description.display_value}</dd>
                <dt>State</dt><dd>{rfc.data.state.display_value}</dd>
                <dt>Approval</dt><dd className="cap">{rfc.data.approval.display_value}</dd>
                <dt>Type · Risk · Impact</dt><dd>{rfc.data.type.display_value} · {rfc.data.risk.display_value} · {rfc.data.impact.display_value}</dd>
                <dt>Assignment group</dt><dd>{rfc.data.assignment_group.display_value || '—'}</dd>
                <dt>Planned</dt><dd>{formatSnDate(rfc.data.start_date.value)} → {formatSnDate(rfc.data.end_date.value)}</dd>
                <dt>Raised</dt><dd>{formatSnDate(rfc.data.sys_created_on.value)}</dd>
              </dl>
            ) : <p className="error">{r.requestForChange} was not found in ServiceNow.</p>
          ) : missing.length ? (
            <p className="muted">Upload <strong className="warn-text">{missing.join(' and ')}</strong> evidence above; the RFC can be raised once both sections have at least one image.</p>
          ) : (
            <div className="actions left">
              <p className="muted">Evidence is complete. The RFC can be raised now.</p>
              {!raising && <button className="small" onClick={() => setRaising(true)}>Raise RFC</button>}
            </div>
          )}
        </section>
      )}

      <div className="two-col">
        <section className="card">
          <div className="section-head">
            <h3>Release window</h3>
            <WindowBadge status={w.status} />
          </div>
          <dl className="grid">
            <dt>Starts</dt><dd>{formatInZone(w.startUtc, w.timezone)}</dd>
            <dt>Ends</dt><dd>{formatInZone(w.endUtc, w.timezone)}</dd>
            <dt>Duration</dt><dd>{formatDuration(w.startUtc, w.endUtc)}</dd>
            {formatLocal(w.startUtc) !== formatInZone(w.startUtc, w.timezone) && (
              <><dt>Your time</dt><dd>{formatLocal(w.startUtc)} → {formatLocal(w.endUtc)} <span className="muted small">({localZone()})</span></dd></>
            )}
          </dl>
        </section>
        <section className="card">
          <h3>Rollback plan</h3>
          <p>
            If the release fails, roll back from <strong>v{r.version}</strong> to <strong>v{r.rollbackVersion}</strong>
            {w.status !== 'completed' && <> before the window closes ({formatInZone(w.endUtc, w.timezone)})</>}.
          </p>
          {app.needsRfc && <p className="muted small" style={{ marginTop: '.5rem' }}>Used as the RFC's backout plan unless you write a different one.</p>}
        </section>
      </div>

      <section className="card">
        <h3>Release notes</h3>
        <ul className="notes">{r.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
      </section>

      <div className="two-col">
        <section className="card">
          <h3>Environments</h3>
          <table>
            <tbody>
              {app.environments.map((e) => (
                <tr key={e.name}>
                  <td><strong>{e.name}</strong></td>
                  <td><a href={e.url} target="_blank" rel="noreferrer">{e.url.replace(/^https?:\/\//, '')}</a></td>
                  <td style={{ textAlign: 'right' }}>{e.requiresChangeRequest ? <span className="badge badge-hold">RFC</span> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="card">
          <div className="section-head">
            <h3>Application</h3>
            <Link className="small" to={`/applications/${app.id}`}>View application</Link>
          </div>
          <dl className="grid">
            <dt>Owner</dt><dd>{app.owner.team} · <a href={`mailto:${app.owner.email}`}>{app.owner.email}</a></dd>
            <dt>Repository</dt><dd><a href={app.repository.url} target="_blank" rel="noreferrer">{app.repository.url.replace(/^https?:\/\//, '')}</a></dd>
            <dt>Configuration item</dt><dd>{app.servicenow.configurationItem}</dd>
            <dt>Assignment group</dt><dd>{app.servicenow.assignmentGroup}</dd>
            <dt>Change type</dt><dd className="cap">{app.servicenow.changeType}</dd>
          </dl>
        </section>
      </div>
    </div>
  );
}

function RaiseRfc({ app, onDone }: { app: ReleaseDetail; onDone: () => void }) {
  const r = app.release;
  const toast = useToast();
  const create = useCreateRfc(app.id, r.version);
  const risks = useChoices('change_request', 'risk');
  const impacts = useChoices('change_request', 'impact');
  const images = r.evidence.dev.length + r.evidence.qa.length;
  const [form, setForm] = useState({
    justification: '',
    implementation_plan: `Deploy ${app.name} v${r.version} to ${app.environments.map((e) => e.name).join(', ')} during the release window.`,
    test_plan: '',
    backout_plan: `Roll back ${app.name} from v${r.version} to v${r.rollbackVersion}.`,
    risk: '3',
    impact: '2',
  });
  const bind = (k: keyof typeof form) => ({
    value: form[k],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value }),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate(form, {
      onSuccess: (res) => {
        const failed = res.attachmentErrors ?? [];
        toast(failed.length
          ? `RFC ${res.number.display_value} raised, but ${failed.length} image(s) could not be attached`
          : `RFC ${res.number.display_value} raised with ${images} evidence image${images > 1 ? 's' : ''} attached`, failed.length ? 'error' : 'info');
        onDone();
      },
    });
  };

  return (
    <form className="card form" onSubmit={submit} style={{ borderColor: 'var(--accent)' }}>
      <div className="section-head">
        <div>
          <h3>Raise RFC for v{r.version}</h3>
          <p className="muted small">
            A <strong>{app.servicenow.changeType}</strong> change for <strong>{app.servicenow.assignmentGroup}</strong>. The release window, notes,
            environments and configuration item are added automatically, and {images} evidence image{images > 1 ? 's are' : ' is'} attached.
          </p>
        </div>
      </div>
      <label className="required"><span>Justification</span>
        <textarea {...bind('justification')} rows={2} minLength={5} required autoFocus placeholder="Why is this change needed?" />
      </label>
      <label className="required"><span>Implementation plan</span><textarea {...bind('implementation_plan')} rows={3} minLength={5} required /></label>
      <div className="row two">
        <label><span>Test plan</span><textarea {...bind('test_plan')} rows={2} placeholder="How will the change be verified?" /></label>
        <label><span>Backout plan</span><textarea {...bind('backout_plan')} rows={2} /></label>
      </div>
      <div className="row two">
        <label><span>Risk</span><select {...bind('risk')}>{risks.data?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
        <label><span>Impact</span><select {...bind('impact')}>{impacts.data?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
      </div>
      <ApiErrors error={create.error} />
      <div className="actions">
        <button type="button" className="secondary" onClick={onDone}>Cancel</button>
        <button disabled={create.isPending}>{create.isPending ? 'Raising RFC and attaching evidence…' : 'Raise RFC'}</button>
      </div>
    </form>
  );
}
