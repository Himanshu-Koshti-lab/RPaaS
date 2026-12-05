# RFCs and approvals

To manage RFCs, open **RFCs** in the top bar, or **Manage RFC** on a release page. The list shows RFCs raised by RPaaS. Switch to **All change requests** to see every change request in ServiceNow.

## Lifecycle

| Type | States |
|---|---|
| Normal | New → Assess → Authorize → Scheduled → Implement → Review → Closed |
| Emergency, Standard | New → Authorize → Scheduled → Implement → Review → Closed |

An RFC raised from a release starts in **Authorize**.

## Actions

| Action | Allowed when | Effect |
|---|---|---|
| Next step | The RFC is open | Moves the RFC one state forward. States can't be skipped. |
| **Approve** | The RFC is in Authorize. Only its approvers can approve, once each. | When both have approved, the RFC moves to Scheduled. |
| **Reject** | The RFC is in Authorize. Only its approvers can reject, and a reason is needed. | The RFC goes back to New. **Request approval** asks the same approvers again. |
| **Close RFC** | The RFC is in Implement or Review | Closes the RFC as Successful, Successful with issues or Unsuccessful. Notes are needed. |
| **Cancel RFC** | The RFC is open. A reason is needed. | Cancels the RFC. |
| Assign, comment, work note | The RFC is open | Saved in ServiceNow. |

The release's audit log records every action. RPaaS writes to ServiceNow as its integration user, so comments and decisions carry the name of the person who made them.

## Approvals

- **Two approvers.** They must be two different active users, and neither can be the person raising the RFC.
- **Storage.** Each approver has a record in ServiceNow's `sysapproval_approver` table. Each decision is also added to the RFC as a work note.
- **Where to see them.** The dashboard's **Approval** column shows *Pending 1/2*, *Approved 2/2* or *Rejected*. The **Raised by** column shows who raised the RFC.
- **Change requests created outside RPaaS** have no approval records. Any signed-in user can approve or reject them.

> On a real ServiceNow instance, approval rules usually create the approval records. In that case, let ServiceNow create them and use RPaaS only to show and decide them.
