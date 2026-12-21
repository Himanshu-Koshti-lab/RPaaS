import type { AboutContent } from './About'

export const ABOUT: AboutContent = {
  app: 'RPaaS',
  tagline: 'Release Page as a Service',
  intro:
    'Every release of your application gets its own page: when it ships, what is in it, how to roll it back, the DEV and QA evidence that it was tested, and the ServiceNow RFC that approves it. RPaaS fills in the RFC and attaches the evidence for you, so a release to prod is one click once two approvers agree.',
  diagramTitle: 'How a release goes through RPaaS',
  nodes: [
    { id: 'approvers', col: 1, row: 0, title: 'Approvers', sub: 'two, on the release page', tone: 'warn' },
    { id: 'team', col: 0, row: 1, title: 'Your team', sub: 'in a browser', tone: 'violet' },
    { id: 'rpaas', col: 1, row: 1, title: 'RPaaS', sub: 'release pages', tone: 'accent' },
    { id: 'sn', col: 2, row: 1, title: 'ServiceNow', sub: 'change requests (RFC)', tone: 'ok' },
    { id: 'db', col: 1, row: 2, title: 'PostgreSQL', sub: 'apps, releases, evidence', tone: 'sky' },
  ],
  steps: [
    { from: 'team', to: 'rpaas', lane: -1, label: 'registers app + release', detail: 'form or Import JSON' },
    { from: 'rpaas', to: 'db', label: 'saves the release page', detail: '/<app>/release/v<version>' },
    { from: 'team', to: 'rpaas', lane: 1, label: 'uploads DEV + QA evidence', detail: 'PNG/JPEG/GIF/WebP, ≤ 10 MB' },
    { from: 'rpaas', to: 'sn', lane: -1, label: 'raises the RFC', detail: 'Table API, evidence attached' },
    { from: 'approvers', to: 'rpaas', label: 'both approve', detail: '→ RFC Scheduled' },
    { from: 'sn', to: 'rpaas', lane: 1, label: 'status changes', detail: 'HMAC-signed webhook' },
  ],
  stepsTitle: 'Bring your application in four steps',
  cards: [
    {
      title: 'Register the application',
      body: 'Applications → Register application, or Import JSON with the template in `docs/application.template.json`: owner, repository, ServiceNow settings and environments.',
      code: '{\n  "id": "orders",\n  "name": "Orders",\n  "owner": { "team": "Payments", "email": "payments@example.com" },\n  "repository": { "url": "https://github.com/org/orders", "defaultBranch": "main" },\n  "servicenow": { "configurationItem": "orders", "assignmentGroup": "Service Desk",\n                  "changeType": "normal", "incidentCategory": "software" },\n  "environments": [{ "name": "dev", "url": "…" }, { "name": "prod", "url": "…" }]\n}',
    },
    {
      title: 'Create a release',
      body: 'From the application page: version, rollback version, date, window and timezone, and notes. The window has to start in the future.',
      note: 'The release page lives at `/<app-id>/release/v<version>`: link it from your PR or pipeline.',
    },
    {
      title: 'Upload the evidence',
      body: 'At least one DEV and one QA image: build, deployment, smoke checks, test runs, sign-off. RPaaS checks the file content, not just the extension.',
    },
    {
      title: 'Raise the RFC (prod only)',
      body: 'Enter the justification, plans, risk and impact, and choose two approvers. RPaaS fills in the rest, attaches the evidence, and the RFC moves to Scheduled when both approve.',
      note: 'Correlation ID in ServiceNow: `rpaas:<app-id>:<version>`.',
    },
  ],
  codeTitle: 'Automate it',
  stacks: [
    {
      name: 'Import a file',
      hint: 'Load an application (and its releases) from the command line, the same format as Import JSON:',
      code: 'npm run db:import -- applications/orders.json',
    },
    {
      name: 'Release URL',
      hint: 'Every release has a stable address you can print at the end of a pipeline:',
      code: 'echo "Release page: $RPAAS_URL/orders/release/v2.4.0"',
    },
    {
      name: 'RFC fields',
      hint: 'What RPaaS puts into ServiceNow for you:',
      code: 'short_description  [Orders] Release v2.4.0\nstart / end        the release window, in UTC\nbackout_plan       roll back to the rollback version\nrequested_by       the signed-in user\ncorrelation_id     rpaas:orders:2.4.0\nattachments        the DEV and QA evidence',
    },
  ],
  talks: [
    ['Your team → RPaaS', 'applications, releases, evidence uploads', 'per release', 'sign-in (or Sign in with Heimdall), HTTP-only session cookie, CSRF'],
    ['RPaaS → PostgreSQL', 'applications, releases, evidence, audit log', 'on every change', 'its own database from PGaas'],
    ['RPaaS → ServiceNow', 'creates and updates the RFC, attaches evidence', 'when the RFC is raised or moved', 'OAuth client; credentials never reach the browser'],
    ['ServiceNow → RPaaS', 'notifications (approved, scheduled, closed)', 'when the RFC changes', 'HMAC signature, rejected otherwise'],
  ],
  foot: 'An RFC is needed only when the application has a `prod` environment. Guides: `docs/guides/release-workflow.md` · `docs/guides/rfcs-and-approvals.md`.',
}
