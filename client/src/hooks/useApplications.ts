import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { http } from '../api/http';
import type { RfcRecord } from './useChanges';
import type { Application, ApplicationInfo, ApplicationSummary, Choice, Evidence, EvidenceKind, ReleaseDetail, ReleaseInput, ReleaseRow, SnRecord } from '../api/types';

type FileErrors = { file: string; issues: string[] }[];

export const useApplications = () =>
  useQuery({ queryKey: ['applications'], queryFn: () => http<{ items: ApplicationSummary[]; errors: FileErrors }>('/api/applications') });

export const useApplication = (id: string | undefined) =>
  useQuery({ queryKey: ['applications', id], queryFn: () => http<Application>(`/api/applications/${id}`), enabled: !!id });

// Keys start with 'change_requests' so live ServiceNow updates (SSE) for change requests refresh them
export const useReleaseRows = () =>
  useQuery({
    queryKey: ['change_requests', 'releases'],
    queryFn: () => http<{ items: ReleaseRow[]; errors: FileErrors; servicenowError?: string }>('/api/applications/releases'),
  });

export const useRelease = (appId: string, version: string) =>
  useQuery({
    queryKey: ['applications', appId, version],
    queryFn: () => http<ReleaseDetail>(`/api/applications/${encodeURIComponent(appId)}/releases/${encodeURIComponent(version)}`),
  });

export const useRfc = (appId: string, version: string, enabled: boolean) =>
  useQuery({
    queryKey: ['change_requests', 'release', appId, version],
    queryFn: () => http<RfcRecord | null>(`/api/applications/${appId}/releases/${version}/rfc`),
    enabled,
  });

export const useGroups = () =>
  useQuery({ queryKey: ['groups'], queryFn: () => http<Choice[]>('/api/meta/groups'), staleTime: 10 * 60_000 });

export type RfcInput = {
  approvers: string[];
  justification: string;
  implementation_plan: string;
  test_plan?: string;
  backout_plan?: string;
  risk: string;
  impact: string;
};

export const useCreateRfc = (appId: string, version: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: RfcInput) => http<SnRecord & { attachmentErrors?: string[] }>(`/api/applications/${appId}/releases/${version}/rfc`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['applications'] });
      qc.invalidateQueries({ queryKey: ['change_requests'] });
    },
  });
};

const invalidateApps = (qc: ReturnType<typeof useQueryClient>) => {
  qc.invalidateQueries({ queryKey: ['applications'] });
  qc.invalidateQueries({ queryKey: ['change_requests', 'releases'] });
};

export const useRegisterApplication = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ApplicationInfo) => http<{ id: string }>('/api/applications', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => invalidateApps(qc),
  });
};

export const useUpdateApplication = (id: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ApplicationInfo) => http<Application>(`/api/applications/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
    onSuccess: () => invalidateApps(qc),
  });
};

export const useCreateRelease = (appId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ReleaseInput) =>
      http<{ appId: string; version: string }>(`/api/applications/${appId}/releases`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => invalidateApps(qc),
  });
};

export const evidenceUrl = (appId: string, version: string, kind: EvidenceKind, id: string) =>
  `/api/applications/${appId}/releases/${version}/evidence/${kind}/${id}`;

export const useUploadEvidence = (appId: string, version: string, kind: EvidenceKind) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (files: File[]) => {
      const body = new FormData();
      files.forEach((f) => body.append('files', f));
      // No Content-Type header: the browser sets the multipart boundary
      const res = await fetch(`/api/applications/${appId}/releases/${version}/evidence/${kind}`, { method: 'POST', body, credentials: 'include' });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message ?? res.statusText);
      return (await res.json()) as Evidence;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['applications', appId, version] });
      qc.invalidateQueries({ queryKey: ['change_requests', 'releases'] });
    },
  });
};

export const useDeleteEvidence = (appId: string, version: string, kind: EvidenceKind) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => http<Evidence>(evidenceUrl(appId, version, kind, id), { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['applications', appId, version] });
      qc.invalidateQueries({ queryKey: ['change_requests', 'releases'] });
    },
  });
};
