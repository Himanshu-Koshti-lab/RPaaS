import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useChoices, useCreateIncident } from '../hooks/useIncidents';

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
    <form className="card form" onSubmit={submit}>
      <h2>New incident</h2>
      <label>Short description<input {...bind('short_description')} minLength={5} maxLength={160} required /></label>
      <label>Description<textarea {...bind('description')} rows={5} maxLength={4000} /></label>
      <div className="row">
        <label>Category
          <select {...bind('category')}>{categories.data?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
        </label>
        <label>Impact
          <select {...bind('impact')}>{levels.data?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
        </label>
        <label>Urgency
          <select {...bind('urgency')}>{levels.data?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
        </label>
      </div>
      {create.error && <p className="error">{create.error.message}</p>}
      <div className="actions">
        <button type="button" className="secondary" onClick={() => nav(-1)}>Cancel</button>
        <button disabled={create.isPending}>{create.isPending ? 'Submitting…' : 'Submit'}</button>
      </div>
    </form>
  );
}
