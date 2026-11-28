import { Link, NavLink, Route, Routes } from 'react-router-dom';
import { useLogout, useMe } from './hooks/useAuth';
import { useServerEvents } from './hooks/useServerEvents';
import { Loading } from './components/ui';
import { ToastProvider } from './components/Toast';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Applications } from './pages/Applications';
import { RegisterApplication } from './pages/RegisterApplication';
import { ApplicationDetail } from './pages/ApplicationDetail';
import { EditApplication } from './pages/EditApplication';
import { NewRelease } from './pages/NewRelease';
import { ReleasePage } from './pages/ReleasePage';
import { IncidentList } from './pages/IncidentList';
import { IncidentDetail } from './pages/IncidentDetail';
import { NewIncident } from './pages/NewIncident';
import { NotFound } from './pages/NotFound';

const initials = (name: string) => name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

export function App() {
  const me = useMe();
  const logout = useLogout();
  const lastEvent = useServerEvents(!!me.data);

  if (me.isLoading) return <Loading />;
  if (!me.data) return <Login />;

  return (
    <ToastProvider>
      <header className="topbar">
        <Link to="/" className="brand"><span className="brand-mark">R</span> RPaaS</Link>
        <nav>
          <NavLink to="/" end>Dashboard</NavLink>
          <NavLink to="/applications">Applications</NavLink>
          <NavLink to="/incidents">Incidents</NavLink>
        </nav>
        <span className="spacer" />
        <span className="live small muted" title={lastEvent ? `Last update: ${lastEvent.number} ${lastEvent.operation}` : 'Listening for ServiceNow updates'}>
          <span className="live-dot" /><span className="label">Live</span>
        </span>
        <div className="user">
          <span className="avatar" aria-hidden>{initials(me.data.name)}</span>
          <span className="name small">{me.data.name}</span>
          <button className="link small" onClick={() => logout.mutate()}>Sign out</button>
        </div>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/applications" element={<Applications />} />
          <Route path="/applications/register" element={<RegisterApplication />} />
          <Route path="/applications/:appId" element={<ApplicationDetail />} />
          <Route path="/applications/:appId/edit" element={<EditApplication />} />
          <Route path="/applications/:appId/releases/new" element={<NewRelease />} />
          <Route path="/:appId/release/:version" element={<ReleasePage />} />
          <Route path="/incidents" element={<IncidentList />} />
          <Route path="/incidents/new" element={<NewIncident />} />
          <Route path="/incidents/:id" element={<IncidentDetail />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
    </ToastProvider>
  );
}
