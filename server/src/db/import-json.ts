/**
 * Imports application JSON files into the database.
 *
 *   npm run db:import -- <file-or-folder> [...more]            import new applications, skip existing ones
 *   npm run db:import -- <file-or-folder> [...more] --replace  also overwrite applications that already exist
 *
 * A folder imports every *.json file in it. The format is docs/application.template.json
 * (the same files the "Import JSON" button on the Register application page accepts).
 */
import fs from 'fs/promises';
import path from 'path';
import { pool } from './pool';
import { migrate } from './migrate';
import { applicationSchema } from '../applications/store';
import { audit, findApplication, saveApplication, withAppLock } from '../applications/repository';

const args = process.argv.slice(2);
const replace = args.includes('--replace');
const targets = args.filter((a) => a !== '--replace');

async function filesFrom(target: string): Promise<string[]> {
  const full = path.resolve(target);
  const stat = await fs.stat(full).catch(() => null);
  if (!stat) throw new Error(`Not found: ${target}`);
  if (stat.isFile()) return [full];
  return (await fs.readdir(full)).filter((f) => f.endsWith('.json')).sort().map((f) => path.join(full, f));
}

async function main() {
  if (!targets.length) {
    console.error('usage: npm run db:import -- <file-or-folder> [...] [--replace]');
    process.exitCode = 1;
    return;
  }
  const files = (await Promise.all(targets.map(filesFrom))).flat();
  if (!files.length) return console.log('No .json files found.');
  await migrate(() => undefined);

  const counts = { imported: 0, replaced: 0, skipped: 0, invalid: 0 };
  for (const file of files) {
    const name = path.relative(process.cwd(), file);
    let data: unknown;
    try {
      data = JSON.parse(await fs.readFile(file, 'utf8'));
    } catch (e) {
      counts.invalid++;
      console.log(`✗ ${name}: not valid JSON (${(e as Error).message})`);
      continue;
    }
    const parsed = applicationSchema.safeParse(data);
    if (!parsed.success) {
      counts.invalid++;
      console.log(`✗ ${name}: ${parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
      continue;
    }
    const app = parsed.data;
    const outcome = await withAppLock(async () => {
      const exists = !!(await findApplication(app.id));
      if (exists && !replace) return 'skipped' as const;
      await saveApplication(app);
      await audit({ actor: 'db:import', action: exists ? 'application.replaced' : 'application.imported', applicationId: app.id, details: { file: path.basename(file) } });
      return exists ? ('replaced' as const) : ('imported' as const);
    });
    counts[outcome]++;
    console.log(`${outcome === 'skipped' ? '–' : '✓'} ${name}: ${outcome} (${app.id}, ${app.releases.length} release(s))`);
  }
  console.log(`\n${counts.imported} imported, ${counts.replaced} replaced, ${counts.skipped} skipped (already in database), ${counts.invalid} invalid`);
  if (counts.skipped) console.log('Add --replace to overwrite existing applications.');
  if (counts.invalid) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error(e.message ?? e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
