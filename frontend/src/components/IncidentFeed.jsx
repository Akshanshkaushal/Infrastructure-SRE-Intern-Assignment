import { AlertTriangle, Database, Layers, ServerCog, Zap } from 'lucide-react';
import { useIncidentsStore } from '../store/incidentsStore.js';

const iconByType = {
  RDBMS: Database,
  NOSQL: Database,
  CACHE: Zap,
  QUEUE: Layers,
  MCP_HOST: ServerCog,
  API: AlertTriangle
};

export default function IncidentFeed({ incidents, selectedId }) {
  const selectIncident = useIncidentsStore((state) => state.selectIncident);

  return (
    <aside className="feed-panel">
      <div className="panel-heading">
        <h2>Live Feed</h2>
        <span>{incidents.length}</span>
      </div>
      <div className="incident-list">
        {incidents.map((incident) => {
          const Icon = iconByType[incident.component_type] || AlertTriangle;
          return (
            <button
              type="button"
              key={incident.id}
              className={`incident-row ${selectedId === incident.id ? 'selected' : ''}`}
              onClick={() => selectIncident(incident.id)}
            >
              <span className={`severity-badge ${incident.severity}`}>{incident.severity}</span>
              <span className="incident-icon"><Icon size={18} /></span>
              <span className="incident-copy">
                <strong>{incident.component_id}</strong>
                <small>{incident.status} · {incident.signal_count} signals</small>
              </span>
            </button>
          );
        })}
        {incidents.length === 0 ? <div className="empty-state">No active incidents</div> : null}
      </div>
    </aside>
  );
}
