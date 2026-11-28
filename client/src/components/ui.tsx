import { ReactNode, useEffect } from 'react';
import { Link } from 'react-router-dom';

export type Crumb = { label: string; to?: string };

export function PageHeader(props: { title: ReactNode; subtitle?: ReactNode; crumbs?: Crumb[]; actions?: ReactNode; docTitle?: string }) {
  useDocumentTitle(props.docTitle ?? (typeof props.title === 'string' ? props.title : undefined));
  return (
    <div className="page-header">
      <div className="titles">
        {props.crumbs && (
          <nav className="crumbs" aria-label="Breadcrumb">
            {props.crumbs.map((c, i) => (
              <span key={i} className="crumbs">
                {i > 0 && <span aria-hidden>/</span>}
                {c.to ? <Link to={c.to}>{c.label}</Link> : <span>{c.label}</span>}
              </span>
            ))}
          </nav>
        )}
        <h1>{props.title}</h1>
        {props.subtitle && <p className="muted">{props.subtitle}</p>}
      </div>
      {props.actions && <div className="actions">{props.actions}</div>}
    </div>
  );
}

export function useDocumentTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} · RPaaS` : 'RPaaS';
  }, [title]);
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="state" role="status">
      <div className="spinner" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({ error, onRetry, title = 'Something went wrong' }: { error: unknown; onRetry?: () => void; title?: string }) {
  return (
    <div className="state">
      <h3>{title}</h3>
      <p>{error instanceof Error ? error.message : String(error)}</p>
      {onRetry && <button className="secondary" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card state">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Banner({ tone, children }: { tone: 'warn' | 'error' | 'info'; children: ReactNode }) {
  return <div className={`banner ${tone}`} role={tone === 'error' ? 'alert' : undefined}>{children}</div>;
}

/** Field-level validation errors returned by the API (zod issues). */
export function ApiErrors({ error }: { error: unknown }) {
  if (!error) return null;
  const body = (error as { body?: { details?: { path: (string | number)[]; message: string }[] } }).body;
  return (
    <Banner tone="error">
      <div>
        <strong>{(error as Error).message}</strong>
        {body?.details && (
          <ul className="field-errors">
            {body.details.map((d, i) => (
              <li key={i}>{d.path.length ? <><code>{d.path.join('.')}</code>: </> : null}{d.message}</li>
            ))}
          </ul>
        )}
      </div>
    </Banner>
  );
}
