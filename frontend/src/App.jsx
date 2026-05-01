import { useEffect } from 'react';
import { Activity, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useIncidentsStore } from './store/incidentsStore.js';
import IncidentFeed from './components/IncidentFeed.jsx';
import IncidentDetail from './components/IncidentDetail.jsx';

export default function App() {
  const {
    incidents,
    selectedId,
    detail,
    loadingFeed,
    error,
    health,
    fetchIncidents,
    fetchHealth
  } = useIncidentsStore();

  useEffect(() => {
    fetchHealth();
    fetchIncidents();
    const interval = setInterval(() => {
      fetchHealth();
      fetchIncidents();
    }, 3000);
    return () => clearInterval(interval);
  }, [fetchHealth, fetchIncidents]);

  const activeP0 = incidents.filter((incident) => incident.severity === 'P0').length;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-block">
          <div className="brand-mark"><Activity size={22} /></div>
          <div>
            <h1>Incident Management Console</h1>
            <p>{incidents.length} active incidents · {activeP0} P0</p>
          </div>
        </div>
        <div className="topbar-actions">
          <span className={`health-pill ${health?.status === 'ok' ? 'ok' : 'bad'}`}>
            {health?.status === 'ok' ? <Wifi size={16} /> : <WifiOff size={16} />}
            {health?.status || 'checking'}
          </span>
          <button className="icon-button" onClick={fetchIncidents} title="Refresh incidents" type="button">
            <RefreshCw size={18} className={loadingFeed ? 'spin' : ''} />
          </button>
        </div>
      </header>

      {error ? <div className="global-error">{error}</div> : null}

      <main className="workspace">
        <IncidentFeed incidents={incidents} selectedId={selectedId} />
        <IncidentDetail detail={detail} />
      </main>
    </div>
  );
}
