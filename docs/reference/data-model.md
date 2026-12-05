# Data model

## Pages

| Page | URL |
|---|---|
| Dashboard | `/` |
| Applications | `/applications` |
| Register application | `/applications/register` |
| Application / edit | `/applications/<app-id>` · `/applications/<app-id>/edit` |
| New release | `/applications/<app-id>/releases/new` |
| Release page | `/<app-id>/release/v<version>` |
| RFCs / RFC | `/rfcs` · `/rfcs/<sys_id>` |

These application IDs are reserved because they clash with app URLs: `api`, `webhooks`, `applications`, `rfcs`, `incidents`, `register`, `releases`, `login`, `new` and `edit`.

## Where data lives

| Data | Stored in |
|---|---|
| Applications, environments, releases, evidence details, sessions, audit log | Postgres |
| Evidence image files | On disk in `evidence/<app-id>/<version>/dev\|qa/` (git-ignored), and attached to the RFC |
| RFCs, comments, attachments, users, groups | ServiceNow, read live and not copied |

Read an application's audit log at `/api/applications/<app-id>/activity`.

## Application fields

The format is in [`application.template.json`](../application.template.json).

| Field | Meaning |
|---|---|
| `id`, `name`, `description` | Identity. `id` is used in URLs and may contain only lowercase letters, digits and dashes. |
| `version`, `status` | The version in prod, and whether the application is active, deprecated or retired |
| `owner`, `repository`, `tags` | Ownership and where the code is |
| `servicenow` | Configuration item, assignment group, change type and category used for RFCs |
| `environments` | The name and URL of each environment. Only `prod` needs an RFC. |
| `releases` | Version, planned date, rollback version, window (start, end, timezone), notes, RFC number and evidence |

## Tables

| Table | Holds |
|---|---|
| `applications` | One row per application |
| `environments` | Each application's environments, in order. The database computes `requires_rfc`, which is true only for `prod`. |
| `releases` | One row per release. The window is stored as entered and as exact instants. |
| `evidence` | DEV and QA image details. They are deleted with their release. |
| `audit_log` | Who did what, and when |
| `session` | Sign-in sessions. Expired ones are removed every 15 minutes. |
| `schema_migrations` | Which migrations have run |

**The database enforces these rules:**

- The window ends after it starts.
- The rollback version differs from the release version.
- Every release has at least one note.
- Each RFC number belongs to one release only.
- IDs and evidence types are valid.

Deleting an application deletes its environments, releases and evidence details.
