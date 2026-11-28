import { Link } from 'react-router-dom';
import { useIncidentStats } from '../hooks/useIncidents';

export function Dashboard() {
  const { data, isLoading, error } = useIncidentStats();
  if (isLoading) return <p className="muted">Loading…</p>;
  if (error) return <p className="error">{error.message}</p>;
  const total = data!.reduce((s, g) => s + g.count, 0);
  return (
    <>
      <h2>Incidents by state</h2>
      <div className="tiles">
        <Link className="tile" to="/incidents">
          <span className="tile-n">{total}</span>
          <span className="tile-l">All</span>
        </Link>
        {data!.map((g) => (
          <Link key={g.state} className="tile" to={`/incidents?state=${g.state}`}>
            <span className="tile-n">{g.count}</span>
            <span className="tile-l">{g.label}</span>
          </Link>
        ))}
      </div>
    </>
  );
}
