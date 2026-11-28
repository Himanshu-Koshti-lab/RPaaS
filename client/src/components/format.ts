const fmt = (iso: string, timeZone?: string) =>
  new Intl.DateTimeFormat(undefined, {
    timeZone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
  }).format(new Date(iso));

export const formatInZone = (iso: string, timeZone: string) => fmt(iso, timeZone);
export const formatLocal = (iso: string) => fmt(iso);
export const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function formatDuration(startIso: string, endIso: string) {
  const mins = Math.round((Date.parse(endIso) - Date.parse(startIso)) / 60_000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return [h && `${h}h`, m && `${m}m`].filter(Boolean).join(' ') || '0m';
}

export function formatRelative(iso: string, now = Date.now()) {
  const diff = Date.parse(iso) - now;
  const abs = Math.abs(diff);
  const days = Math.floor(abs / 86_400_000);
  const hours = Math.floor((abs % 86_400_000) / 3_600_000);
  const mins = Math.floor((abs % 3_600_000) / 60_000);
  const span = days ? `${days}d ${hours}h` : hours ? `${hours}h ${mins}m` : `${mins}m`;
  return diff >= 0 ? `in ${span}` : `${span} ago`;
}

export const WINDOW_LABEL = { upcoming: 'Upcoming', in_progress: 'In progress', completed: 'Completed' } as const;

/** ServiceNow glide_date_time value ("YYYY-MM-DD HH:mm:ss", UTC) → local, readable. */
export function formatSnDate(value?: string) {
  if (!value) return '';
  const d = new Date(value.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
}

export const formatDate = (ymd: string) =>
  new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${ymd}T12:00:00`));

export const bumpPatch = (v: string) => {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(v);
  return m ? `${m[1]}.${m[2]}.${Number(m[3]) + 1}` : '';
};

export const compareVersions = (a: string, b: string) => {
  const pa = a.split(/[-+]/)[0].split('.').map(Number);
  const pb = b.split(/[-+]/)[0].split('.').map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
};

/** Wall-clock time ("2026-12-15T10:00") in a timezone → UTC ISO string (mirrors the server). */
export function zonedToUtc(local: string, timeZone: string): string {
  const offset = (instant: number) => {
    const p = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(new Date(instant));
    const n = (t: string) => Number(p.find((x) => x.type === t)!.value);
    return Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second')) - Math.floor(instant / 1000) * 1000;
  };
  const [d, t] = local.split('T');
  const [y, mo, da] = d.split('-').map(Number);
  const [h, mi] = t.split(':').map(Number);
  const wall = Date.UTC(y, mo - 1, da, h, mi);
  let utc = wall - offset(wall);
  utc = wall - offset(utc);
  return new Date(utc).toISOString();
}

/** Today's date (YYYY-MM-DD) in a timezone */
export const todayIn = (timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
