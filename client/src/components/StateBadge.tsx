import type { SnField } from '../api/types';

const tone: Record<string, string> = { '1': 'new', '2': 'progress', '3': 'hold', '6': 'resolved', '7': 'closed', '8': 'closed' };

export function StateBadge({ field }: { field?: SnField }) {
  if (!field) return null;
  return <span className={`badge badge-${tone[field.value] ?? 'new'}`}>{field.display_value}</span>;
}

export function PriorityBadge({ field }: { field?: SnField }) {
  if (!field) return null;
  return <span className={`prio prio-${field.value}`}>{field.display_value}</span>;
}
