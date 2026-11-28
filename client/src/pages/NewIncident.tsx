import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useChoices, useCreateIncident } from '../hooks/useIncidents';
import { ApiErrors, PageHeader } from '../components/ui';

export function NewIncident() {
  const nav = useNavigate();
  const create = useCreateIncident();
  const categories = useChoices('incident', 'category');
  const levels = useChoices('incident', 'urgency');
  const [form, setForm] = useState({ short_description: '', description: '', urgency: '3', impact: '3', category: 'inquiry' });
  const bind = (k: keyof typeof form) => ({
    value: form[k],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value }),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate(form, { onSuccess: (rec) => nav(`/incidents/${rec.sys_id.value}`) });
  };
  return (
    <div className="narrow" style={{ margin: '0 auto' }}>
    <PageHeader title="New incident" crumbs={[{ label: 'Incidents', to: '/incidents' }, { label: 'New' }]} />
    <form className="card form" onSubmit={submit}>
      <label className="required"><span>Short description</span><input {...bind('short_description')} minLength={5} maxLength={160} required autoFocus /></label>
      <label><span>Description</span><textarea {...bind('description')} rows={5} maxLength={4000} /></label>
      <div className="row">
        <label><span>Category</span>
          <select {...bind('category')}>{categories.data?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
        </label>
        <label><span>Impact</span>
          <select {...bind('impact')}>{levels.data?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
        </label>
        <label><span>Urgency</span>
          <select {...bind('urgency')}>{levels.data?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
        </label>
      </div>
      <ApiErrors error={create.error} />
      <div className="actions">
        <button type="button" className="secondary" onClick={() => nav(-1)}>Cancel</button>
        <button disabled={create.isPending}>{create.isPending ? 'Submitting…' : 'Submit'}</button>
      </div>
    </form>
    </div>
  );
}
