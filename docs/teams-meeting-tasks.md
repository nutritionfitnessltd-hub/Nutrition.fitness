# Automatic Teams meeting tasks

The five-minute `/api/teams-meeting-sync/` cron uses the existing Microsoft application credentials (`EXCHANGE_*`) and existing `OPENAI_API_KEY`. It accepts only the cron secret and rejects browser origins. Connections provides administrator-only access checks, a synthetic extraction test (no task writes), and pause/resume controls.

Scope is fixed to scheduled non-channel meetings organised by `james@nutrition.fitness`, Microsoft user `0f0590a2-6f91-44e8-8bb3-8912a46ffe4b`. It does not import ad hoc calls, channel meetings or other organisers. Teams must produce a transcript; this integration does not start recordings or enable transcription. Only transcripts created after activation are imported. The cron revisits the last seven days, processes one transcript per run, and waits for Microsoft’s `endDateTime` plus two minutes. When the organiser export omits the end time, it fetches transcript metadata before continuing.

Microsoft setup requires the existing application’s `OnlineMeetingTranscript.Read.All` application permission with admin consent, an application access policy assigned to James only, and Graph transcript access enabled in Teams meeting settings. Do not assign the policy globally. Policy changes may take up to 30 minutes to propagate. Existing Exchange mailbox permissions remain unchanged. No recording, mail-reading, calendar-reading or meeting-writing permissions are requested.

Administrator example, replacing the app ID with the ID displayed in Connections:

```powershell
Connect-MicrosoftTeams
New-CsApplicationAccessPolicy -Identity 'NUFI-James-Meeting-Tasks' -AppIds '<existing-app-client-id>' -Description 'Read James organised meeting transcripts for workspace tasks'
Grant-CsApplicationAccessPolicy -PolicyName 'NUFI-James-Meeting-Tasks' -Identity '0f0590a2-6f91-44e8-8bb3-8912a46ffe4b'
```

Inspect any existing user policy before assigning one; preserve other authorised app IDs if a policy already exists. Microsoft guidance: https://learn.microsoft.com/en-us/graph/cloud-communication-online-meeting-application-access-policy and https://learn.microsoft.com/en-us/graph/api/onlinemeeting-getalltranscripts?view=graph-rest-1.0 .

AI input is the transcript, meeting date, enabled workspace team members, active projects and existing task titles for the same call. Transcript content is treated as untrusted data. Output must match a strict schema, reference valid directory IDs and include an exact supporting quote. Missing owners go to James with an assignment note; missing deadlines remain blank. Names alone never create accounts. Requests use `store:false`; full transcripts are not persisted by the workspace.

Configuration and import receipts live in the existing service-only `nufi_library_display` table under `private:teams-meeting-*` IDs. A conditional version claim serialises each transcript import. The validated task plan is saved before tasks are inserted; failures reuse it, and deterministic task IDs plus conflict-ignore inserts prevent duplicate retries or overwriting human edits. Existing same-call task titles are supplied to extraction to avoid repeated actions across stopped/resumed transcripts. Completed receipts discard the intermediate plan; assigned tasks retain their own supporting quote and source reference. No task notification emails are sent by this integration.

Known Microsoft permission failures are visible in Connections and checked again after 15 minutes. Permission-list success is not proof that transcript content has been retrieved; the first actual import verifies that step. Failed imports are retried inside the seven-day polling window. Longer outages need an explicit recovery/backfill decision. Do not backdate activation as a routine repair because that can create tasks from historical meetings.

Validation covers organiser scope, absent end times, exact evidence validation, inactive directory filtering, deadlines, concurrent claims, uncertain saves, pause, credential isolation, hostile pagination and cron authorisation. A real transcribed meeting is required for end-to-end production verification.
