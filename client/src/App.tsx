import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useLogout, useMe } from './hooks/useAuth';
import { useServerEvents } from './hooks/useServerEvents';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { IncidentList } from './pages/IncidentList';
import { IncidentDetail } from './pages/IncidentDetail';
import { NewIncident } from './pages/NewIncident';

export function App() {
  const me = useMe();
  const logout = useLogout();
  const lastEvent = useServerEvents(!!me.data);

  if (me.isLoading) return <p className="muted center">Loading…</p>;
  if (!me.data) return <Login />;

  return (
    <div className="shell">
      <header>
        <strong>RPaaS</strong>
        <nav>
          <NavLink to="/" end>Dashboard</NavLink>
          <NavLink to="/incidents">Incidents</NavLink>
        </nav>
        <span className="spacer" />
        {lastEvent && (
          <span className="muted small" title="Last live update from ServiceNow">
            ● {lastEvent.number} {lastEvent.operation}
          </span>
        )}
        <span>{me.data.name}</span>
        <button className="link" onClick={() => logout.mutate()}>Sign out</button>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/incidents" element={<IncidentList />} />
          <Route path="/incidents/new" element={<NewIncident />} />
          <Route path="/incidents/:id" element={<IncidentDetail />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
    </div>
  );
}
