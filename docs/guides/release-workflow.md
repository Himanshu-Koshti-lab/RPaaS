# Release workflow

```mermaid
flowchart LR
    A(["Register application"]) --> B["Create release<br/>version · rollback · window"]
    B --> C["Upload DEV evidence"] & D["Upload QA evidence"]
    C & D --> E{"Deploys to prod?"}
    E -- "No" --> F["Deploy in the window"] --> Z(["Release complete"])
    E -- "Yes" --> H["Raise RFC<br/>2 approvers · evidence attached"]
    H --> I["Both approve → Scheduled"] --> M["Implement → Close RFC"] --> Z
```

## Steps

1. **Register the application** (Applications → Register application). Enter its owner, repository, ServiceNow settings and environments.
2. **Create a release** from the application page. Enter the version, rollback version, date, window, timezone and notes. The window has to start in the future, in the release's timezone.
3. **Upload DEV evidence**, such as screenshots of the build, deployment and smoke checks.
4. **Upload QA evidence**, such as test runs and sign-off.
5. **Raise the RFC.** This step applies only to applications with a `prod` environment. Enter the justification, plans, risk and impact, and choose two approvers. RPaaS fills in everything else.
6. **The approvers decide** on the release page. When both approve, the RFC moves to Scheduled.
7. **Manage the RFC** through implementation and closure. See [RFCs and approvals](rfcs-and-approvals.md).
8. **Track the window.** It moves from Upcoming to In progress to Completed.

## RFC rules

- An RFC is needed only if the application has an environment named `prod`.
- At least one DEV image and one QA image are needed before you can raise the RFC.
- Images can be PNG, JPEG, GIF or WebP. Each can be up to 10 MB, with up to 20 per section. RPaaS checks the file content, not just the extension.
- Once the RFC is raised, its evidence is attached in ServiceNow and can no longer be changed.
- A release can have only one RFC.

## What goes into the RFC

| ServiceNow field | Filled in from |
|---|---|
| Short description | `[<application>] Release v<version>` |
| Description | Release notes, window, environments, configuration item, repository, owner and a link to the release page |
| Type, category, assignment group | The application's ServiceNow settings |
| Planned start and end | The release window, converted to UTC |
| Backout plan | Roll back to the rollback version (editable) |
| Justification, plans, risk, impact | What you enter when raising the RFC |
| Requested by | The signed-in user |
| Correlation ID | `rpaas:<app-id>:<version>` |
| Attachments | The DEV and QA evidence |
