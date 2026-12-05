# Features and screenshots

| Feature | What it does |
|---|---|
| **Release pages** | One page per release at `/<app-id>/release/v<version>`. It shows progress, the release window in the release's timezone and in yours, the rollback version, notes, environments and the owner. |
| **Dashboard** | Lists every release with its window, evidence, RFC state and next step. Filter by Active, Needs action, Upcoming, In progress or Completed. |
| **Application registry** | Register, edit, search and import applications as JSON. |
| **DEV and QA evidence** | Screenshots for each release. Both are required before an RFC can be raised, and both are attached to it. |
| **RFCs** | Creates a ServiceNow change request from the release in one click. Only applications that deploy to `prod` need one. |
| **RFC management** | Takes an RFC through assessment, two-person approval, implementation, review and closure. Also covers assigning, comments and work notes. |
| **Live updates** | Changes in ServiceNow show up in the browser as they happen. |
| **Local ServiceNow** | A ServiceNow stand-in that runs in Docker, so no real instance is needed. |
| **Postgres storage** | Tables are created automatically. Backup and restore are one command each. |

The default release window is 10:00–14:00 on the planned date, and it can be changed.

## Screenshots

| | |
|---|---|
| **Dashboard**<br>![Dashboard](../screenshots/dashboard.png) | **Release page**<br>![Release page](../screenshots/release-page.png) |
| **Evidence needed before the RFC**<br>![Evidence required](../screenshots/release-evidence-required.png) | **RFC**<br>![RFC](../screenshots/rfc.png) |
| **Approver's view**<br>![Approvals pending](../screenshots/approvals-pending.png) | **Approved by both approvers**<br>![Approvals approved](../screenshots/approvals-approved.png) |
| **Applications**<br>![Applications](../screenshots/applications.png) | **Application with its releases**<br>![Application](../screenshots/application.png) |
| **Register application**<br>![Register application](../screenshots/register-application.png) | **New release**<br>![New release](../screenshots/new-release.png) |
| **Sign in**<br>![Sign in](../screenshots/login.png) | |
