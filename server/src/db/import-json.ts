/**
 * Imports application JSON files (the pre-Postgres storage format) into the database.
 *
 *   npm run db:import              import new applications, skip ones already in the database
 *   npm run db:import -- --replace replace applications that already exist
 *
 * Reads APPLICATIONS_DIR (default ./application). Evidence image files stay where they are.
 */
import fs from 'fs/promises';
import path from 'path';
import { pool } from './pool';
import { migrate } from './migrate';
import { applicationSchema } from '../applications/store';
import { audit, findApplication, saveApplication, withAppLock } from '../applications/repository';

const dir = path.resolve(process.env.APPLICATIONS_DIR ?? path.join(process.cwd(), 'application'));
const replace = process.argv.includes('--replace');

async function main() {
  await migrate(() => undefined);
  const files = (await fs.readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith('.json')).sort();
  if (!files.length) return console.log(`No JSON files in ${dir}`);

  const counts = { imported: 0, replaced: 0, skipped: 0, invalid: 0 };
  for (const file of files) {
    const parsed = applicationSchema.safeParse(JSON.parse(await fs.readFile(path.join(dir, file), 'utf8')));
    if (!parsed.success) {
      counts.invalid++;
      console.log(`✗ ${file}: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
      continue;
    }
    const app = parsed.data;
    const outcome = await withAppLock(async () => {
      const exists = !!(await findApplication(app.id));
      if (exists && !replace) return 'skipped' as const;
      await saveApplication(app);
      await audit({ actor: 'db:import', action: exists ? 'application.replaced' : 'application.imported', applicationId: app.id, details: { file } });
      return exists ? ('replaced' as const) : ('imported' as const);
    });
    counts[outcome]++;
    console.log(`${outcome === 'skipped' ? '–' : '✓'} ${file}: ${outcome} (${app.releases.length} release(s))`);
  }
  console.log(`\n${counts.imported} imported, ${counts.replaced} replaced, ${counts.skipped} skipped (already in database), ${counts.invalid} invalid`);
  if (counts.skipped) console.log('Use --replace to overwrite existing applications.');
}

main()
  .catch((e) => {
    console.error(e.message ?? e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
