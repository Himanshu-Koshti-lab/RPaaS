import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { http } from '../api/http';
import type { Approval, ApprovalSummary, Paged, SnRecord } from '../api/types';

export type RfcFilter = { state?: string; q?: string; page?: number; source?: 'rpaas' | 'all' };
export type RfcRecord = SnRecord & { next_state?: string | null; can_close?: boolean; approvals?: Approval[]; approval_summary?: ApprovalSummary };
export type RfcAttachment = { sys_id: string; file_name: string; content_type: string; size_bytes: number; created_on: string };

// Query keys match ServiceNow table names so live updates (SSE) for change_request refresh them
export const useRfcs = (f: RfcFilter) =>
  useQuery({
    queryKey: ['change_requests', 'list', f],
    queryFn: () => {
      const p = new URLSearchParams({ state: f.state || 'open', page: String(f.page ?? 0), source: f.source ?? 'rpaas' });
      if (f.q) p.set('q', f.q);
      return http<Paged<SnRecord>>(`/api/changes?${p}`);
    },
    placeholderData: keepPreviousData,
  });

export const useRfcRecord = (id: string) =>
  useQuery({ queryKey: ['change_request', id], queryFn: () => http<RfcRecord>(`/api/changes/${id}`) });

export const useRfcActivity = (id: string) =>
  useQuery({ queryKey: ['change_request', id, 'activity'], queryFn: () => http<SnRecord[]>(`/api/changes/${id}/activity`) });

export const useRfcAttachments = (id: string) =>
  useQuery({ queryKey: ['change_request', id, 'attachments'], queryFn: () => http<RfcAttachment[]>(`/api/changes/${id}/attachments`) });

export const attachmentUrl = (id: string, attId: string) => `/api/changes/${id}/attachments/${attId}/file`;

function useRfcAction<V>(id: string, path: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: V) => http<RfcRecord>(`/api/changes/${id}/${path}`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: (rec) => {
      qc.setQueryData(['change_request', id], rec);
      qc.invalidateQueries({ queryKey: ['change_request', id, 'activity'] });
      qc.invalidateQueries({ queryKey: ['change_requests'] });
      qc.invalidateQueries({ queryKey: ['applications'] });
    },
  });
}

export const useRfcComment = (id: string) => useRfcAction<{ text: string; internal: boolean }>(id, 'comments');
export const useRfcAssign = (id: string) => useRfcAction<{ assigned_to: string }>(id, 'assign');
export const useRfcTransition = (id: string) => useRfcAction<{ to: string; close_code?: string; close_notes?: string }>(id, 'transition');
export const useRfcApproval = (id: string) => useRfcAction<{ decision: 'approved' | 'rejected'; comment: string }>(id, 'approval');
