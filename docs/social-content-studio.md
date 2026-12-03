# Social Content Studio

Open **Content schedule → Social Content Studio** in the team workspace.

1. Create an individual-post or campaign workspace. Describe the audience, goal, offer, tone and call to action. Optionally choose existing readable content and a planned date range.
2. Generate editable drafts (1–30 per campaign). Each includes a caption, hook, hashtags, visual brief, video script and carousel slide copy where relevant.
3. Open each post to edit the copy, or **Create AI media** to generate images, carousel slides or an AI video. Existing file uploads still work.
4. Choose the planned date and time and submit the finished post to the approval queue.
5. An authorised reviewer approves the exact current revision, then saves a GHL draft or schedules it in GHL. Edits and replacement assets invalidate approval.

## Generation

- Text uses the existing `OPENAI_API_KEY`, with `OPENAI_SOCIAL_MODEL`, `OPENAI_STUDIO_MODEL`, or `gpt-5-mini` in that order.
- Images use the same key and `OPENAI_SOCIAL_IMAGE_MODEL`, default `gpt-image-2.6-flare`. PNG output is square 1024×1024, vertical 864×1536 or landscape 1536×864.
- Video uses Vercel AI Gateway with deployment OIDC, or an existing `AI_GATEWAY_API_KEY` when configured. `NUFI_SOCIAL_VIDEO_MODEL` defaults to `google/veo-3.1-fast-generate-001`: 4, 6 or 8 seconds, vertical or landscape, optional generated audio. The model requires usable Gateway credit; the form checks the balance before queuing a paid video request. The studio administrator can check the connection from the studio home screen.
- Videos are short generated clips, not a timeline editor or long-form video assembly tool. Speech, sound, scenes and on-screen text can be described in the brief.
- Media is stored in the existing private Blob store (`BLOB_READ_WRITE_TOKEN`) and previewed through the authenticated social asset route. Only approved revisions receive short-lived GHL transfer links.

## Background processing and recovery

The existing minute-by-minute `/api/social-sync/` cron handles generation independently of GHL transfers. It runs one generation step at a time; carousel images are saved one by one. Users can leave the page and return to generation history.

Paid requests disable automatic SDK retries. Generation references and plans are saved before subsequent steps. Revision claims and leases prevent duplicate execution. Interrupted starts with an unknown provider outcome are held for checking rather than repeated. Failed jobs with a saved plan, asset or video operation offer **Resume saved generation** without starting another paid generation.

The requesting account and AI permission are checked again in the worker. Media jobs reject stale drafts. Posts cannot be submitted while media generation is active. No generation job approves content, schedules posts or creates GHL records.

## Verification

`node --test tests/social-creative.test.mjs tests/social-schedule.test.mjs tests/social-delivery.test.mjs tests/social-connection-check.test.mjs tests/library-permissions.test.mjs tests/staff-approval-queue.test.mjs`

Run `npm run build` and the existing link checks before release. Live validation must confirm an actual completed provider generation and a saved private asset; mocked provider tests alone do not confirm account credit or model access.
