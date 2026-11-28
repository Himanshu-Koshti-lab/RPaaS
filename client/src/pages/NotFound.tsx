import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../components/ui';

export function NotFound() {
  useDocumentTitle('Not found');
  return (
    <div className="card state">
      <h3>Page not found</h3>
      <p>The page you're looking for doesn't exist or has moved.</p>
      <Link className="button" to="/">Go to dashboard</Link>
    </div>
  );
}
