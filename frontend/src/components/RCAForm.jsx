import { useEffect, useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import { useIncidentsStore } from '../store/incidentsStore.js';

function toLocalInput(value) {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function fromLocalInput(value) {
  return new Date(value).toISOString();
}

export default function RCAForm({ workItem, rca }) {
  const submitRca = useIncidentsStore((state) => state.submitRca);
  const savingRca = useIncidentsStore((state) => state.savingRca);
  const initial = useMemo(() => ({
    start_time: toLocalInput(rca?.start_time || workItem.first_signal_at),
    end_time: toLocalInput(rca?.end_time || workItem.last_signal_at || new Date()),
    category: rca?.category || 'Database',
    fix_applied: rca?.fix_applied || '',
    prevention_steps: rca?.prevention_steps || '',
    submitted_by: rca?.submitted_by || 'ims-console'
  }), [workItem.id, rca?.id]);

  const [form, setForm] = useState(initial);

  useEffect(() => {
    setForm(initial);
  }, [workItem.id, rca?.id]);

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function onSubmit(event) {
    event.preventDefault();
    await submitRca({
      ...form,
      start_time: fromLocalInput(form.start_time),
      end_time: fromLocalInput(form.end_time)
    });
  }

  const invalid = !form.start_time || !form.end_time || !form.category || !form.fix_applied || !form.prevention_steps;

  return (
    <form className="rca-form" onSubmit={onSubmit}>
      <div className="panel-heading">
        <h3>RCA</h3>
        <span>{rca ? 'saved' : 'required'}</span>
      </div>

      <label>
        <span>Incident Start</span>
        <input type="datetime-local" value={form.start_time} onChange={(event) => update('start_time', event.target.value)} />
      </label>

      <label>
        <span>Incident End</span>
        <input type="datetime-local" value={form.end_time} onChange={(event) => update('end_time', event.target.value)} />
      </label>

      <label>
        <span>Root Cause Category</span>
        <select value={form.category} onChange={(event) => update('category', event.target.value)}>
          <option>Database</option>
          <option>Cache</option>
          <option>Queue</option>
          <option>Network</option>
          <option>Deployment</option>
          <option>Capacity</option>
          <option>Third-party</option>
        </select>
      </label>

      <label>
        <span>Fix Applied</span>
        <textarea rows="4" value={form.fix_applied} onChange={(event) => update('fix_applied', event.target.value)} />
      </label>

      <label>
        <span>Prevention Steps</span>
        <textarea rows="4" value={form.prevention_steps} onChange={(event) => update('prevention_steps', event.target.value)} />
      </label>

      <button className="primary-button" type="submit" disabled={invalid || savingRca} title="Save RCA">
        <Save size={18} />
        <span>{savingRca ? 'Saving' : 'Save RCA'}</span>
      </button>
    </form>
  );
}
