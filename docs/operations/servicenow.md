# ServiceNow

## Local ServiceNow

ServiceNow has no Docker image, so `servicenow-mock/` provides a stand-in with no dependencies. Start it with `npm run up` (Docker) or `npm run sn:local`. It emulates:

- OAuth (client credentials, password and refresh token) and basic auth
- The Table API, including encoded queries, display values, field lists, paging and counts
- Comments and work notes, and the Stats, Attachment and Service Catalog APIs
- Signed change notifications sent to the app, like a Business Rule would send

It comes with sample users, groups, change requests and catalog items. Run `npm run sn:reset` to restore them. Its credentials are listed in [Configuration](../reference/configuration.md#development-credentials).

## Using a real instance

1. Get a free Personal Developer Instance at developer.servicenow.com.
2. Create an integration user with web service access and the `itil` role.
3. Under **System OAuth → Application Registry**, create an OAuth endpoint for external clients.
4. For live updates, add a Business Rule on `change_request` that POSTs signed events to `<app-url>/webhooks/servicenow`. When developing locally, expose the app through a tunnel such as ngrok.
5. Set the `SN_*` variables in `.env`. See [Configuration](../reference/configuration.md).
