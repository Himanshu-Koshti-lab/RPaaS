import { AsyncLocalStorage } from 'async_hooks';
import pg from 'pg';
import { config } from '../config';

// Return DATE and TIMESTAMP (without time zone) as plain strings, not JS Dates shifted to the server's timezone
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);
pg.types.setTypeParser(pg.types.builtins.TIMESTAMP, (v) => v);

/** Optional schema (used by tests to isolate their tables). */
export const DB_SCHEMA = process.env.DB_SCHEMA;

export const pool = new pg.Pool({
  connectionString: config.DATABASE_URL,
  max: 10,
  ...(DB_SCHEMA ? { options: `-c search_path=${DB_SCHEMA}` } : {}),
});
pool.on('error', (err) => console.error('postgres pool error', err.message));

type Queryable = Pick<pg.PoolClient, 'query'>;
const txStore = new AsyncLocalStorage<pg.PoolClient>();

export const inTransaction = () => !!txStore.getStore();

/** The current transaction's client if inside withTransaction, otherwise the pool. */
export const db = (): Queryable => txStore.getStore() ?? pool;

/** Runs fn in a transaction; db() inside fn (and anything it awaits) uses that transaction. Nested calls reuse it. */
export async function withTransaction<T>(fn: () => Promise<T>): Promise<T> {
  if (txStore.getStore()) return fn();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await txStore.run(client, fn);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}
