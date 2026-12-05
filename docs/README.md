# RPaaS documentation

Each page covers one topic. To add a topic, add a page and link it here. Other pages don't need to change.

## Guides: using RPaaS

| Page | Read it to |
|---|---|
| [Features and screenshots](guides/features.md) | See what RPaaS does |
| [Release workflow](guides/release-workflow.md) | Take a release from registration to completion |
| [RFCs and approvals](guides/rfcs-and-approvals.md) | Manage change requests and approve or reject them |

## Reference

| Page | Covers |
|---|---|
| [Configuration and credentials](reference/configuration.md) | Environment variables and development sign-ins |
| [Commands](reference/commands.md) | Every `npm` and `make` command |
| [Data model](reference/data-model.md) | Pages and URLs, where data is stored, application fields and tables |
| [Architecture and security](reference/architecture.md) | How the code is organised and how it is protected |

## Operations: running RPaaS

| Page | Covers |
|---|---|
| [Database](operations/database.md) | Database modes, migrations, import, backup and restore, reset, tests |
| [Database from PGaas](operations/database-pgaas.md) | How PGaas delivers the database, with flow charts |
| [ServiceNow](operations/servicenow.md) | The local ServiceNow and connecting a real instance |
| [Deployment](operations/deployment.md) | Container image and the kind cluster |
| [Troubleshooting](operations/troubleshooting.md) | Common errors and fixes |

## Files

- [`application.template.json`](application.template.json) is the application format used by **Import JSON** and `npm run db:import`.
- [`screenshots/`](screenshots) holds the images used in these docs.

## Roadmap

- Single sign-on (OIDC) instead of development sign-in
- Service Catalog requests from the UI
- Playwright end-to-end tests and monitoring dashboards
