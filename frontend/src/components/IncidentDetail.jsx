import { Clock, GitPullRequestArrow, ShieldCheck } from 'lucide-react';
import StatusStepper from './StatusStepper.jsx';
import RCAForm from './RCAForm.jsx';

function formatDate(value) {
  if (!value) {
    return '-';
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'medium'
  }).format(new Date(value));
}

export default function IncidentDetail({ detail }) {
  if (!detail) {
    return <section className="detail-panel empty-detail">Select an incident</section>;
  }

  const { work_item: workItem, rca, signals } = detail;

  return (
    <section className="detail-panel">
      <div className="detail-header">
        <div>
          <div className="detail-kicker">{workItem.component_type}</div>
          <h2>{workItem.title}</h2>
          <p>{workItem.component_id}</p>
        </div>
        <span className={`severity-large ${workItem.severity}`}>{workItem.severity}</span>
      </div>

      <div className="facts-grid">
        <div className="fact">
          <Clock size={18} />
          <span>First signal</span>
          <strong>{formatDate(workItem.first_signal_at)}</strong>
        </div>
        <div className="fact">
          <GitPullRequestArrow size={18} />
          <span>Status</span>
          <strong>{workItem.status}</strong>
        </div>
        <div className="fact">
          <ShieldCheck size={18} />
          <span>RCA</span>
          <strong>{rca ? `${Math.round(rca.mttr_seconds / 60)} min MTTR` : 'Required'}</strong>
        </div>
      </div>

      <StatusStepper workItem={workItem} hasRca={Boolean(rca)} />

      <div className="split-content">
        <RCAForm workItem={workItem} rca={rca} />
        <div className="signals-panel">
          <div className="panel-heading">
            <h3>Raw Signals</h3>
            <span>{signals.length}</span>
          </div>
          <div className="signal-list">
            {signals.map((signal) => (
              <pre key={signal.signal_id}>{JSON.stringify(signal, null, 2)}</pre>
            ))}
            {signals.length === 0 ? <div className="empty-state">No linked signals</div> : null}
          </div>
        </div>
      </div>
    </section>
  );
}
