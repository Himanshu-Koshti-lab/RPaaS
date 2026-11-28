import { AxiosError } from 'axios';
import { table } from './tables';

/**
 * RFC approvals, stored in ServiceNow's standard approval table (sysapproval_approver):
 * one record per approver, linked to the change request by `sysapproval`.
 */
const approvals = table('sysapproval_approver');
const journal = table('sys_journal_field');

export type ApprovalState = 'requested' | 'approved' | 'rejected' | 'not_required';

export type Approval = {
  sys_id: string;
  approver: { sys_id: string; name: string };
  state: ApprovalState;
  comment: string;
  decided_on: string; // ServiceNow date-time (UTC) of the last change, empty while requested
};

export type ApprovalSummary = {
  status: 'none' | 'requested' | 'approved' | 'rejected';
  total: number;
  approved: number;
  rejected: number;
  pending: number;
  rejectedBy?: string;
};

/** Combined result of a set of approvals: any rejection rejects; all approved approves; otherwise still requested. */
export function summarize(list: Pick<Approval, 'state' | 'approver'>[]): ApprovalSummary {
  const active = list.filter((a) => a.state !== 'not_required');
  const approved = active.filter((a) => a.state === 'approved').length;
  const rejected = active.filter((a) => a.state === 'rejected');
  const pending = active.filter((a) => a.state === 'requested').length;
  const status = list.length === 0 ? 'none' : rejected.length ? 'rejected' : pending === 0 && approved > 0 ? 'approved' : 'requested';
  return { status, total: list.length, approved, rejected: rejected.length, pending, ...(rejected[0] ? { rejectedBy: rejected[0].approver.name } : {}) };
}

/** A table that has never had a record may not exist yet on the local ServiceNow; treat that as "no approvals". */
const isMissingTable = (e: unknown) => e instanceof AxiosError && e.response?.status === 400;

/** Approvals for several change requests in one call, keyed by change request sys_id. */
export async function approvalsFor(changeIds: string[], withComments = false): Promise<Map<string, Approval[]>> {
  const out = new Map<string, Approval[]>();
  const ids = changeIds.filter((id) => /^[0-9a-f]{32}$/.test(id));
  if (!ids.length) return out;
  let items: any[];
  try {
    ({ items } = await approvals.list({
      query: `sysapprovalIN${ids.join(',')}^ORDERBYsys_created_on`,
      fields: 'sys_id,approver,sysapproval,state,sys_updated_on,sys_created_on',
      limit: 1000,
    }));
  } catch (e) {
    if (isMissingTable(e)) return out;
    throw e;
  }

  const comments = new Map<string, string>();
  if (withComments && items.length) {
    const { items: notes } = await journal.list({
      query: `element_idIN${items.map((a) => a.sys_id.value).join(',')}^element=comments^ORDERBYDESCsys_created_on`,
      fields: 'element_id,value',
      limit: 1000,
    });
    for (const n of notes as any[]) if (!comments.has(n.element_id.value)) comments.set(n.element_id.value, n.value.value);
  }

  for (const a of items) {
    const changeId = a.sysapproval.value;
    const state = a.state.value as ApprovalState;
    const list = out.get(changeId) ?? [];
    list.push({
      sys_id: a.sys_id.value,
      approver: { sys_id: a.approver.value, name: a.approver.display_value || a.approver.value },
      state,
      // A pending approval has no current decision, so no current comment (it may hold one from an earlier round)
      comment: state === 'requested' ? '' : comments.get(a.sys_id.value) ?? '',
      decided_on: state === 'requested' ? '' : a.sys_updated_on.value,
    });
    out.set(changeId, list);
  }
  return out;
}

export const approvalsForChange = async (changeId: string, withComments = true) =>
  (await approvalsFor([changeId], withComments)).get(changeId) ?? [];

export async function createApprovals(changeId: string, approverIds: string[]) {
  for (const approver of approverIds) {
    await approvals.create({ sysapproval: changeId, document_id: changeId, source_table: 'change_request', approver, state: 'requested' });
  }
}

export const setApproval = (approvalId: string, state: ApprovalState, comment?: string) =>
  approvals.update(approvalId, { state, ...(comment ? { comments: comment } : {}) });
