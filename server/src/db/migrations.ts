/**
 * Schema migrations, applied in order and recorded in schema_migrations.
 * Never edit a migration that has shipped; add a new one.
 */
export const migrations: { version: number; name: string; sql: string }[] = [
  {
    version: 1,
    name: 'applications, releases, evidence, audit log, sessions',
    sql: `
CREATE TABLE applications (
  id                     text PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  name                   text NOT NULL,
  description            text NOT NULL DEFAULT '',
  current_version        text NOT NULL,
  status                 text NOT NULL CHECK (status IN ('active', 'deprecated', 'retired')),
  owner_team             text NOT NULL,
  owner_email            text NOT NULL,
  repository_url         text NOT NULL,
  repository_branch      text NOT NULL,
  sn_configuration_item  text NOT NULL,
  sn_assignment_group    text NOT NULL,
  sn_change_type         text NOT NULL CHECK (sn_change_type IN ('standard', 'normal', 'emergency')),
  sn_category            text NOT NULL,
  tags                   text[] NOT NULL DEFAULT '{}',
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE environments (
  application_id  text NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  name            text NOT NULL,
  url             text NOT NULL,
  position        int  NOT NULL,
  -- An RFC is required only for prod; enforced by the database
  requires_rfc    boolean GENERATED ALWAYS AS (lower(btrim(name)) = 'prod') STORED,
  PRIMARY KEY (application_id, name)
);

CREATE TABLE releases (
  application_id      text NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  version             text NOT NULL,
  planned_date        date NOT NULL,
  rollback_version    text NOT NULL,
  -- Wall-clock window as entered, plus its timezone ...
  window_start_local  timestamp NOT NULL,
  window_end_local    timestamp NOT NULL,
  window_timezone     text NOT NULL,
  -- ... and the same window as instants, for sorting and filtering
  window_start        timestamptz NOT NULL,
  window_end          timestamptz NOT NULL,
  notes               text[] NOT NULL,
  request_for_change  text NOT NULL DEFAULT '',
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (application_id, version),
  CHECK (window_end > window_start),
  CHECK (rollback_version <> version),
  CHECK (cardinality(notes) > 0)
);
CREATE INDEX releases_window_start_idx ON releases (window_start);
CREATE UNIQUE INDEX releases_rfc_idx ON releases (request_for_change) WHERE request_for_change <> '';

CREATE TABLE evidence (
  id               text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{16}$'),
  application_id   text NOT NULL,
  release_version  text NOT NULL,
  kind             text NOT NULL CHECK (kind IN ('dev', 'qa')),
  file_name        text NOT NULL,
  content_type     text NOT NULL CHECK (content_type IN ('image/png', 'image/jpeg', 'image/gif', 'image/webp')),
  size_bytes       int  NOT NULL CHECK (size_bytes >= 0),
  uploaded_by      text NOT NULL,
  uploaded_at      timestamptz NOT NULL,
  FOREIGN KEY (application_id, release_version) REFERENCES releases(application_id, version) ON DELETE CASCADE
);
CREATE INDEX evidence_release_idx ON evidence (application_id, release_version, kind, uploaded_at);

CREATE TABLE audit_log (
  id               bigserial PRIMARY KEY,
  at               timestamptz NOT NULL DEFAULT now(),
  actor            text NOT NULL,
  action           text NOT NULL,
  application_id   text,
  release_version  text,
  details          jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX audit_log_app_idx ON audit_log (application_id, at DESC);

-- express-session store (connect-pg-simple)
CREATE TABLE session (
  sid     varchar NOT NULL PRIMARY KEY,
  sess    json NOT NULL,
  expire  timestamp(6) NOT NULL
);
CREATE INDEX session_expire_idx ON session (expire);
`,
  },
];
