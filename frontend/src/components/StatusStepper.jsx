import { CheckCircle2, PlayCircle, Search, XCircle } from 'lucide-react';
import { useIncidentsStore } from '../store/incidentsStore.js';

const steps = [
  { status: 'OPEN', icon: PlayCircle },
  { status: 'INVESTIGATING', icon: Search },
  { status: 'RESOLVED', icon: CheckCircle2 },
  { status: 'CLOSED', icon: XCircle }
];

export default function StatusStepper({ workItem, hasRca }) {
  const transition = useIncidentsStore((state) => state.transition);

  return (
    <div className="status-strip">
      {steps.map(({ status, icon: Icon }) => (
        <button
          type="button"
          key={status}
          className={`status-button ${workItem.status === status ? 'active' : ''}`}
          onClick={() => transition(status)}
          disabled={workItem.status === status || (status === 'CLOSED' && !hasRca)}
          title={status === 'CLOSED' && !hasRca ? 'Complete RCA before closing' : `Move to ${status}`}
        >
          <Icon size={17} />
          <span>{status}</span>
        </button>
      ))}
    </div>
  );
}
