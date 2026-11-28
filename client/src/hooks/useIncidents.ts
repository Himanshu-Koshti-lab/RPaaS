import { useMutation, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { http } from '../api/http';
import type { Choice, JournalEntry, Paged, SnRecord } from '../api/types';

export type IncidentFilter = { state?: string; q?: string; page?: number };

export const useIncidents = (f: IncidentFilter) =>
  useQuery({
    queryKey: ['incidents', f],
    queryFn: () => {
      const p = new URLSearchParams();
      if (f.state) p.set('state', f.state);
      if (f.q) p.set('q', f.q);
      p.set('page', String(f.page ?? 0));
      return http<Paged<SnRecord>>(`/api/incidents?${p}`);
    },
    placeholderData: keepPreviousData,
  });

export const useIncident = (id: string) =>
  useQuery({ queryKey: ['incident', id], queryFn: () => http<SnRecord>(`/api/incidents/${id}`) });

export const useActivity = (id: string) =>
  useQuery({ queryKey: ['incident', id, 'activity'], queryFn: () => http<JournalEntry[]>(`/api/incidents/${id}/activity`) });

export const useChoices = (table: string, field: string) =>
  useQuery({ queryKey: ['choices', table, field], queryFn: () => http<Choice[]>(`/api/meta/choices/${table}/${field}`), staleTime: 10 * 60_000 });

export const useIncidentStats = () =>
  useQuery({ queryKey: ['incidents', 'stats'], queryFn: () => http<{ state: string; label: string; count: number }[]>('/api/meta/stats/incidents') });

function useIncidentMutation<V>(id: string, path: string, method = 'POST') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: V) => http<SnRecord>(`/api/incidents/${id}${path}`, { method, body: JSON.stringify(body) }),
    onSuccess: (rec) => {
      qc.setQueryData(['incident', id], rec);
      qc.invalidateQueries({ queryKey: ['incident', id, 'activity'] });
      qc.invalidateQueries({ queryKey: ['incidents'] });
    },
  });
}

export const useUpdateIncident = (id: string) => useIncidentMutation<Record<string, string>>(id, '', 'PATCH');
export const useComment = (id: string) => useIncidentMutation<{ text: string; internal: boolean }>(id, '/comments');
export const useResolve = (id: string) => useIncidentMutation<{ close_code: string; close_notes: string }>(id, '/resolve');
export const useClose = (id: string) => useIncidentMutation<Record<string, never>>(id, '/close');
export const useReopen = (id: string) => useIncidentMutation<Record<string, never>>(id, '/reopen');

export const useCreateIncident = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: object) => http<SnRecord>('/api/incidents', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['incidents'] }),
  });
};
