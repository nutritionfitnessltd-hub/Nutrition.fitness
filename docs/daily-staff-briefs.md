# Weekday morning briefs

Human team members receive a personal nutrition.fitness brief at 08:00 Europe/London, Monday–Friday. Account owners are included even when they use administrator sign-in rather than a staff password. Disabled staff are excluded. AI workers do not receive emails; their saved work appears for the managers assigned to them.

The saved organisation roles (including acting occupants and AI support) determine reporting scope. Profile reporting lines provide the fallback when no organisation roles have been saved. Managers see their downstream reporting team, not everyone in the same named team. Reporting and recipient eligibility are checked again immediately before sending.

The brief uses standalone assignments, project task entries, and saved AI content. It lists personal priorities, deadlines, waiting/review statuses, progress since the last accepted brief, reporting-team work and verified company news. It does not infer work from chat messages or invent completion times. The first brief starts the progress baseline. Shared/published content updates and administrator-written company news supply the shared roundup; private task instructions and financial records are not included.

## Schedule and sending

`/api/daily-brief-sync/` requires the existing `CRON_SECRET` Bearer header and rejects browser-origin requests. Vercel invokes it at 00/15/30/45 minutes during 07:00 and 08:00 UTC on weekdays; the server sends only in the local 08:00 hour. This handles BST/GMT and gives delayed runs additional opportunities. Each recipient/day has a deterministic outbox ID and an optimistic-lock claim, so duplicate invocations cannot send twice. No requests outside the local morning window send emails. Preview deployments never send.

`NUFI_DAILY_BRIEFS_ENABLED=true` is configured in vercel.json. Sending also requires the existing Microsoft 365 credentials and a valid owner in `NUFI_ADMIN_USER_IDS`. An administrator can pause emails in Morning briefs without affecting ordinary task notifications. `?dryRun=1` on the authenticated scheduler returns a recipient/scope plan without recording or sending emails.

Emails are sent from `notifications@nutrition.fitness` through the existing Microsoft Graph connection and saved to its Sent Items. The exact HTML and task-status baseline remain in service-only `studio:notification:*` rows. An accepted result means Microsoft queued the message, not a confirmed delivery receipt. Unknown/uncertain sends are never automatically repeated; check Sent Items. Known failures appear in the existing Connections email activity and can be explicitly retried by an administrator. Recipient and reporting changes invalidate a stale pending or retried brief.

## Manager visibility and news

Home → Morning briefs lists personal emails and reporting-team emails, including send status. An individual email opens a sandboxed, script-free copy of its saved content. Access is recalculated from current reporting lines on every request. A manager cannot open another team's email, and former managers lose access. An email that contained a wider team scope is hidden if the reader no longer has that full scope. Other notification types, password recovery messages and welcome credentials are never shown in this archive.

Preview my next brief renders current task data without sending. Administrators can maintain the Company news field and pause/resume the schedule. News should contain factual company updates and team wins, with no private staff matters.

Validation covers DST and weekends, reporting roles, duplicate runs, archive isolation/revocation, escaped task titles, private preview, Graph acceptance and uncertain results, and account revocation immediately before dispatch.
