import { useQuery } from '@tanstack/react-query';
import { http } from '../api/http';
import type { Choice } from '../api/types';

/** ServiceNow choice list for a table field (e.g. change_request.risk), cached for 10 minutes. */
export const useChoices = (table: string, field: string) =>
  useQuery({ queryKey: ['choices', table, field], queryFn: () => http<Choice[]>(`/api/meta/choices/${table}/${field}`), staleTime: 10 * 60_000 });

export const useUsers = () =>
  useQuery({ queryKey: ['users'], queryFn: () => http<(Choice & { email: string })[]>('/api/users'), staleTime: 10 * 60_000 });
