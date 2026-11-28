import { DB_SCHEMA, pool } from './pool';
import { migrations } from './migrations';

/** Applies pending migrations. Safe to run from several processes at once (advisory lock). */
export async function migrate(log: (msg: string) => void = console.log) {
  const client = await pool.connect();
  try {
    if (DB_SCHEMA) await client.query(`CREATE SCHEMA IF NOT EXISTS "${DB_SCHEMA.replace(/"/g, '')}"`);
    await client.query('SELECT pg_advisory_lock(hashtext($1))', ['rpaas:migrations']);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version int PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
    const { rows } = await client.query<{ version: number }>('SELECT version FROM schema_migrations');
    const applied = new Set(rows.map((r) => r.version));
    for (const m of migrations.filter((x) => !applied.has(x.version)).sort((a, b) => a.version - b.version)) {
      await client.query('BEGIN');
      try {
        await client.query(m.sql);
        await client.query('INSERT INTO schema_migrations (version, name) VALUES ($1, $2)', [m.version, m.name]);
        await client.query('COMMIT');
        log(`migration ${m.version} applied: ${m.name}`);
      } catch (e) {
        await client.query('ROLLBACK');
        throw new Error(`migration ${m.version} failed: ${(e as Error).message}`);
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock(hashtext($1))', ['rpaas:migrations']).catch(() => undefined);
    client.release();
  }
}

// npm run db:migrate
if (require.main === module) {
  migrate()
    .then(() => console.log('database is up to date'))
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
