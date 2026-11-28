import { ChangeEvent, FormEvent, ReactNode, useState } from 'react';
import type { ApplicationInfo, Environment } from '../api/types';
import { useGroups } from '../hooks/useApplications';
import { useChoices } from '../hooks/useIncidents';
import { ApiErrors } from './ui';

type Values = Omit<ApplicationInfo, 'tags'> & { tags: string };

export const emptyApplication = (): ApplicationInfo => ({
  id: '', name: '', description: '', version: '1.0.0', status: 'active',
  owner: { team: '', email: '' },
  repository: { url: '', defaultBranch: 'main' },
  servicenow: { configurationItem: '', assignmentGroup: '', changeType: 'normal', incidentCategory: 'software' },
  environments: [{ name: 'dev', url: '' }, { name: 'qa', url: '' }, { name: 'prod', url: '' }],
  tags: [],
});

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63);
const isProd = (name: string) => name.trim().toLowerCase() === 'prod';

/** Merge any JSON object (an application file or partial one) over the defaults. */
export function fromJson(data: any): ApplicationInfo {
  const base = emptyApplication();
  return {
    ...base,
    ...Object.fromEntries(Object.entries(data ?? {}).filter(([k]) => k in base)),
    owner: { ...base.owner, ...data?.owner },
    repository: { ...base.repository, ...data?.repository },
    servicenow: { ...base.servicenow, ...data?.servicenow },
    environments: Array.isArray(data?.environments) && data.environments.length
      ? data.environments.map((e: Environment) => ({ name: e.name ?? '', url: e.url ?? '' }))
      : base.environments,
    tags: Array.isArray(data?.tags) ? data.tags : [],
  } as ApplicationInfo;
}

export function ApplicationForm(props: {
  initial: ApplicationInfo;
  mode: 'register' | 'edit';
  pending: boolean;
  error: unknown;
  onSubmit: (v: ApplicationInfo) => void;
  onCancel: () => void;
  headerExtra?: ReactNode;
}) {
  const { mode } = props;
  const groups = useGroups();
  const categories = useChoices('incident', 'category');
  const [v, setV] = useState<Values>({ ...props.initial, tags: props.initial.tags.join(', ') });
  const [idTouched, setIdTouched] = useState(mode === 'edit' || !!props.initial.id);
  const [importMsg, setImportMsg] = useState('');

  const set = (patch: Partial<Values>) => setV((x) => ({ ...x, ...patch }));
  const setEnv = (i: number, patch: Partial<Environment>) =>
    set({ environments: v.environments.map((e, j) => (j === i ? { ...e, ...patch } : e)) });
  const hasProd = v.environments.some((e) => isProd(e.name));

  const importJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const app = fromJson(JSON.parse(await file.text()));
      setV({ ...app, tags: app.tags.join(', ') });
      setIdTouched(true);
      setImportMsg(`Loaded ${file.name}. Check the fields, then register.`);
    } catch (err) {
      setImportMsg(`Could not read ${file.name}: ${(err as Error).message}`);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { tags, ...rest } = v;
    props.onSubmit({ ...rest, tags: tags.split(',').map((t) => t.trim()).filter(Boolean) });
  };

  return (
    <form className="card form" onSubmit={submit}>
      {mode === 'register' && (
        <div className="banner info">
          <div style={{ flex: 1 }}>
            Have an application JSON file? Import it to fill in the form.
            {importMsg && <div className="small" style={{ marginTop: '.25rem' }}>{importMsg}</div>}
          </div>
          <label className="button secondary small file-btn">
            Import JSON
            <input type="file" accept="application/json,.json" onChange={importJson} hidden />
          </label>
        </div>
      )}

      <div className="form-section">
        <div className="intro">
          <h3>Basics</h3>
          <p>How the application is named and identified. The ID is used in release page URLs.</p>
        </div>
        <div className="fields">
          <div className="row two">
            <label className="required">
              <span>Name</span>
              <input value={v.name} required maxLength={100} autoFocus={mode === 'register'}
                onChange={(e) => set({ name: e.target.value, ...(!idTouched ? { id: slugify(e.target.value) } : {}) })} />
            </label>
            <label className="required">
              <span>ID</span>
              <input value={v.id} required pattern="[a-z0-9][a-z0-9\-]{1,62}" disabled={mode === 'edit'}
                title="Lowercase letters, digits and dashes" onChange={(e) => (setIdTouched(true), set({ id: e.target.value }))} />
              <span className="hint">{mode === 'edit' ? 'The ID cannot be changed.' : `URL: /${v.id || 'my-app'}/release/v1.0.0`}</span>
            </label>
          </div>
          <label>
            <span>Description</span>
            <input value={v.description} maxLength={500} placeholder="What does this application do?" onChange={(e) => set({ description: e.target.value })} />
          </label>
          <div className="row two">
            <label className="required">
              <span>Current version</span>
              <input value={v.version} required pattern="\d+\.\d+\.\d+.*" placeholder="1.0.0" onChange={(e) => set({ version: e.target.value })} />
              <span className="hint">The version running in prod today.</span>
            </label>
            <label>
              <span>Status</span>
              <select value={v.status} onChange={(e) => set({ status: e.target.value as Values['status'] })}>
                <option value="active">Active</option>
                <option value="deprecated">Deprecated</option>
                <option value="retired">Retired</option>
              </select>
            </label>
          </div>
        </div>
      </div>

      <div className="form-section">
        <div className="intro">
          <h3>Ownership</h3>
          <p>Who is responsible for the application and where its code lives.</p>
        </div>
        <div className="fields">
          <div className="row two">
            <label className="required"><span>Owner team</span>
              <input value={v.owner.team} required onChange={(e) => set({ owner: { ...v.owner, team: e.target.value } })} />
            </label>
            <label className="required"><span>Team email</span>
              <input type="email" value={v.owner.email} required onChange={(e) => set({ owner: { ...v.owner, email: e.target.value } })} />
            </label>
          </div>
          <div className="row">
            <label className="required span2"><span>Repository URL</span>
              <input type="url" value={v.repository.url} required placeholder="https://github.com/org/repo"
                onChange={(e) => set({ repository: { ...v.repository, url: e.target.value } })} />
            </label>
            <label className="required"><span>Default branch</span>
              <input value={v.repository.defaultBranch} required onChange={(e) => set({ repository: { ...v.repository, defaultBranch: e.target.value } })} />
            </label>
          </div>
          <label><span>Tags</span>
            <input value={v.tags} placeholder="payments, customer-facing" onChange={(e) => set({ tags: e.target.value })} />
            <span className="hint">Comma separated.</span>
          </label>
        </div>
      </div>

      <div className="form-section">
        <div className="intro">
          <h3>ServiceNow</h3>
          <p>Used when an RFC is raised: the change request is assigned to this group with this type and category.</p>
        </div>
        <div className="fields">
          <div className="row two">
            <label className="required"><span>Configuration item</span>
              <input value={v.servicenow.configurationItem} required onChange={(e) => set({ servicenow: { ...v.servicenow, configurationItem: e.target.value } })} />
            </label>
            <label className="required"><span>Assignment group</span>
              <select value={v.servicenow.assignmentGroup} required onChange={(e) => set({ servicenow: { ...v.servicenow, assignmentGroup: e.target.value } })}>
                <option value="">{groups.isLoading ? 'Loading groups…' : 'Select a group'}</option>
                {v.servicenow.assignmentGroup && !groups.data?.some((g) => g.value === v.servicenow.assignmentGroup) && (
                  <option value={v.servicenow.assignmentGroup}>{v.servicenow.assignmentGroup}</option>
                )}
                {groups.data?.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
              </select>
            </label>
          </div>
          <div className="row two">
            <label><span>Change type</span>
              <select value={v.servicenow.changeType} onChange={(e) => set({ servicenow: { ...v.servicenow, changeType: e.target.value as Values['servicenow']['changeType'] } })}>
                <option value="standard">Standard</option>
                <option value="normal">Normal</option>
                <option value="emergency">Emergency</option>
              </select>
            </label>
            <label><span>Category</span>
              <select value={v.servicenow.incidentCategory} onChange={(e) => set({ servicenow: { ...v.servicenow, incidentCategory: e.target.value } })}>
                {categories.data?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </label>
          </div>
        </div>
      </div>

      <div className="form-section">
        <div className="intro">
          <h3>Environments</h3>
          <p>Where the application is deployed. An RFC is required only for <strong>prod</strong>.</p>
        </div>
        <div className="fields">
          {v.environments.map((env, i) => (
            <div key={i} className="env-row">
              <input aria-label="Environment name" placeholder="name" value={env.name} required onChange={(e) => setEnv(i, { name: e.target.value })} />
              <input aria-label="Environment URL" type="url" placeholder="https://…" value={env.url} required onChange={(e) => setEnv(i, { url: e.target.value })} />
              {isProd(env.name) ? <span className="badge badge-hold">RFC required</span> : <span className="badge badge-muted">No RFC</span>}
              <button type="button" className="link small" disabled={v.environments.length === 1}
                onClick={() => set({ environments: v.environments.filter((_, j) => j !== i) })}>Remove</button>
            </div>
          ))}
          <div>
            <button type="button" className="secondary small" onClick={() => set({ environments: [...v.environments, { name: '', url: '' }] })}>+ Add environment</button>
          </div>
          {!hasProd && <p className="small warn-text">No prod environment: releases of this application won't need an RFC.</p>}
        </div>
      </div>

      <ApiErrors error={props.error} />

      <div className="form-footer">
        {props.headerExtra}
        <button type="button" className="secondary" onClick={props.onCancel}>Cancel</button>
        <button disabled={props.pending}>
          {props.pending ? 'Saving…' : mode === 'register' ? 'Register application' : 'Save changes'}
        </button>
      </div>
    </form>
  );
}
