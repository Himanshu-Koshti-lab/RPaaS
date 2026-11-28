import { FormEvent, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApplication, useCreateRelease } from '../hooks/useApplications';
import { ApiErrors, ErrorState, Loading, PageHeader } from '../components/ui';
import { useToast } from '../components/Toast';
import { bumpPatch, compareVersions, formatDuration, formatInZone, localZone, todayIn, zonedToUtc } from '../components/format';

/** Default deployment window */
const DEFAULT_START = '10:00';
const DEFAULT_END = '14:00';

const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export function NewRelease() {
  const { appId = '' } = useParams();
  const app = useApplication(appId);
  if (app.isLoading) return <Loading />;
  if (app.error || !app.data) return <ErrorState error={app.error ?? 'Not found'} onRetry={() => app.refetch()} />;
  return <NewReleaseForm app={app.data} />;
}

function NewReleaseForm({ app }: { app: NonNullable<ReturnType<typeof useApplication>['data']> }) {
  const nav = useNavigate();
  const toast = useToast();
  const create = useCreateRelease(app.id);
  const timezones = useMemo(() => Intl.supportedValuesOf('timeZone'), []);
  const latest = [app.version, ...app.releases.map((r) => r.version)].sort(compareVersions).at(-1)!;

  const [v, setV] = useState({
    version: bumpPatch(latest),
    rollbackVersion: app.version,
    plannedDate: '',
    startTime: DEFAULT_START,
    endTime: DEFAULT_END,
    timezone: localZone(),
    notes: '',
  });
  const set = (patch: Partial<typeof v>) => setV((x) => ({ ...x, ...patch }));

  const overnight = v.endTime <= v.startTime;
  const endDate = v.plannedDate ? (overnight ? addDays(v.plannedDate, 1) : v.plannedDate) : '';
  const duration = v.plannedDate
    ? formatDuration(`${v.plannedDate}T${v.startTime}:00Z`, `${endDate}T${v.endTime}:00Z`)
    : '';
  const exists = app.releases.some((r) => r.version === v.version);
  // The window must not have started yet: a past start would show the release as completed straight away
  const startUtc = v.plannedDate && v.startTime ? zonedToUtc(`${v.plannedDate}T${v.startTime}`, v.timezone) : '';
  const startPassed = !!startUtc && Date.parse(startUtc) <= Date.now();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate(
      {
        version: v.version,
        rollbackVersion: v.rollbackVersion,
        plannedDate: v.plannedDate,
        releaseWindow: { start: `${v.plannedDate}T${v.startTime}`, end: `${endDate}T${v.endTime}`, timezone: v.timezone },
        notes: v.notes.split('\n').map((n) => n.replace(/^[-*•]\s*/, '').trim()).filter(Boolean),
      },
      {
        onSuccess: (res) => {
          toast(`Release v${res.version} created. Upload DEV and QA evidence next.`);
          nav(`/${res.appId}/release/v${res.version}`);
        },
      },
    );
  };

  return (
    <div className="narrow" style={{ margin: '0 auto' }}>
      <PageHeader
        title="New release"
        subtitle={<>for <Link to={`/applications/${app.id}`}>{app.name}</Link> · currently v{app.version}</>}
        crumbs={[{ label: 'Applications', to: '/applications' }, { label: app.name, to: `/applications/${app.id}` }, { label: 'New release' }]}
        docTitle={`New release · ${app.name}`}
      />
      <form className="card form" onSubmit={submit}>
        <div className="form-section">
          <div className="intro">
            <h3>Version</h3>
            <p>The version being released, and the version to go back to if it fails.</p>
          </div>
          <div className="fields">
            <div className="row two">
              <label className="required"><span>Release version</span>
                <input value={v.version} required pattern="\d+\.\d+\.\d+.*" autoFocus onChange={(e) => set({ version: e.target.value })} />
                <span className={`hint ${exists ? 'error' : ''}`}>{exists ? `v${v.version} already exists` : `Latest: v${latest}`}</span>
              </label>
              <label className="required"><span>Rollback version</span>
                <input value={v.rollbackVersion} required pattern="\d+\.\d+\.\d+.*" onChange={(e) => set({ rollbackVersion: e.target.value })} />
                <span className="hint">Defaults to the current version.</span>
              </label>
            </div>
          </div>
        </div>

        <div className="form-section">
          <div className="intro">
            <h3>Release window</h3>
            <p>When the deployment happens. The default window is {DEFAULT_START}–{DEFAULT_END}.</p>
          </div>
          <div className="fields">
            <div className="row">
              <label className="required"><span>Date</span>
                <input type="date" value={v.plannedDate} required min={todayIn(v.timezone)} aria-invalid={startPassed} onChange={(e) => set({ plannedDate: e.target.value })} />
              </label>
              <label className="required"><span>Start</span>
                <input type="time" value={v.startTime} required aria-invalid={startPassed} onChange={(e) => set({ startTime: e.target.value })} />
              </label>
              <label className="required"><span>End</span>
                <input type="time" value={v.endTime} required onChange={(e) => set({ endTime: e.target.value })} />
              </label>
            </div>
            <label><span>Timezone</span>
              <select value={v.timezone} onChange={(e) => set({ timezone: e.target.value })}>
                {!timezones.includes(v.timezone) && <option value={v.timezone}>{v.timezone}</option>}
                {timezones.map((tz) => <option key={tz} value={tz}>{tz}</option>)}
              </select>
            </label>
            {startPassed && (
              <p className="small error" role="alert">
                This window would start {formatInZone(startUtc, v.timezone)}, which has already passed. Choose a later start time or another date.
              </p>
            )}
            {v.plannedDate && !startPassed && (
              <p className="small muted">
                {duration} window{overnight && <strong className="warn-text"> · ends the next day ({endDate})</strong>}
              </p>
            )}
          </div>
        </div>

        <div className="form-section">
          <div className="intro">
            <h3>Release notes</h3>
            <p>One change per line. Shown on the release page and copied into the RFC.</p>
          </div>
          <div className="fields">
            <label className="required"><span>Notes</span>
              <textarea rows={6} value={v.notes} required placeholder={'Add dark mode\nFix pagination on the incident list'} onChange={(e) => set({ notes: e.target.value })} />
            </label>
          </div>
        </div>

        <div className="banner info">
          After creating the release, upload DEV and QA evidence on its page{app.needsRfc ? ', then raise the RFC (required for prod).' : '. No RFC is needed: this application has no prod environment.'}
        </div>
        <ApiErrors error={create.error} />

        <div className="form-footer">
          <button type="button" className="secondary" onClick={() => nav(`/applications/${app.id}`)}>Cancel</button>
          <button disabled={create.isPending || exists || startPassed} title={startPassed ? 'The window start has already passed' : undefined}>{create.isPending ? 'Creating…' : 'Create release'}</button>
        </div>
      </form>
    </div>
  );
}
