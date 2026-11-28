/** ServiceNow field returned with sysparm_display_value=all */
export type SnField = { value: string; display_value: string };
export type SnRecord = Record<string, SnField>;

export type User = { email: string; name: string; snUserSysId: string };
export type Paged<T> = { items: T[]; total: number };
export type Choice = { value: string; label: string };
export type JournalEntry = SnRecord;

export type ReleaseWindowInput = { start: string; end: string; timezone: string };

export type ReleaseWindow = ReleaseWindowInput & {
  startUtc: string;
  endUtc: string;
  status: 'upcoming' | 'in_progress' | 'completed';
};

/** requiresChangeRequest is derived by the server: true only for prod */
export type Environment = { name: string; url: string; requiresChangeRequest?: boolean };

export type EvidenceKind = 'dev' | 'qa';
export type EvidenceItem = { id: string; fileName: string; contentType: string; size: number; uploadedBy: string; uploadedAt: string };
export type Evidence = Record<EvidenceKind, EvidenceItem[]>;

export type ApplicationInfo = {
  id: string;
  name: string;
  description: string;
  version: string;
  status: 'active' | 'deprecated' | 'retired';
  owner: { team: string; email: string };
  repository: { url: string; defaultBranch: string };
  servicenow: { configurationItem: string; assignmentGroup: string; changeType: 'standard' | 'normal' | 'emergency'; incidentCategory: string };
  environments: Environment[];
  tags: string[];
};

export type ReleaseInput = {
  version: string;
  plannedDate: string;
  rollbackVersion: string;
  releaseWindow: ReleaseWindowInput;
  notes: string[];
};

export type Release = Omit<ReleaseInput, 'releaseWindow'> & { releaseWindow: ReleaseWindow; requestForChange: string; evidence: Evidence };

export type EvidenceCounts = Record<EvidenceKind, number>;

/** GET /api/applications/:id */
export type Application = ApplicationInfo & {
  needsRfc: boolean;
  releases: (Omit<Release, 'evidence'> & { evidence: EvidenceCounts; rfc: RfcState | null })[];
};

/** GET /api/applications/:id/releases/:version */
export type ReleaseDetail = ApplicationInfo & { needsRfc: boolean; releases: string[]; release: Release };

export type ApplicationSummary = {
  id: string;
  name: string;
  description: string;
  status: ApplicationInfo['status'];
  version: string;
  owner: string;
  environments: string[];
  tags: string[];
  needsRfc: boolean;
  releases: { version: string; plannedDate: string; requestForChange: string; releaseWindow: ReleaseWindow; evidence: EvidenceCounts; rfc: RfcState | null }[];
};

export type ApprovalState = 'requested' | 'approved' | 'rejected' | 'not_required';
export type Approval = { sys_id: string; approver: { sys_id: string; name: string }; state: ApprovalState; comment: string; decided_on: string };
export type ApprovalSummary = { status: 'none' | 'requested' | 'approved' | 'rejected'; total: number; approved: number; rejected: number; pending: number; rejectedBy?: string };

export type RfcState = {
  sys_id: string; state: string; stateLabel: string; approval: string; raisedBy: string; approvals: ApprovalSummary;
  closeCode: string;
  approvers: { sys_id: string; name: string; state: ApprovalState }[];
};

export type ReleaseRow = {
  appId: string;
  appName: string;
  owner: string;
  currentVersion: string;
  version: string;
  rollbackVersion: string;
  plannedDate: string;
  releaseWindow: ReleaseWindow;
  requestForChange: string;
  needsRfc: boolean;
  evidence: Record<EvidenceKind, number>;
  rfc: RfcState | null;
};
