# Social Content Studio

Open **Content schedule → Social Content Studio** in the team workspace.

1. Create an individual-post or campaign workspace. Describe the audience, goal, offer, tone and call to action. Optionally choose existing readable content and a planned date range.
2. Generate editable drafts (1–30 per campaign). Each includes a caption, hook, hashtags, visual brief, video script and carousel slide copy where relevant.
3. Open each post to edit the copy, or **Create AI media** to generate images, carousel slides and read generated video scripts. Upload finished videos through the post editor.
4. Choose the planned date and time and submit the finished post to the approval queue.
5. An authorised reviewer approves the exact current revision, then saves a GHL draft or schedules it in GHL. Edits and replacement assets invalidate approval.

## Generation

- Text uses the existing `OPENAI_API_KEY`, with `OPENAI_SOCIAL_MODEL`, `OPENAI_STUDIO_MODEL`, or `gpt-5-mini` in that order.
- Images use the same key and `OPENAI_SOCIAL_IMAGE_MODEL`, default `gpt-image-2.6-flare`. PNG output is square 1024×1024, vertical 864×1536 or landscape 1536×864.
- All AI generation uses the configured OpenAI account directly. No AI Gateway, Veo or other provider is called, and the studio does not request Gateway credit.
- OpenAI retired the Sora models and Videos API on 24 September 2026 with no direct replacement. Native moving-footage generation is unavailable. The studio still generates video scripts and accepts finished video uploads for approval and GHL scheduling.
- Building narrated MP4s from OpenAI images, scripts and speech would be a separate composition workflow. It has not been substituted for native video generation.
- Media is stored in the existing private Blob store (`BLOB_READ_WRITE_TOKEN`) and previewed through the authenticated social asset route. Only approved revisions receive short-lived GHL transfer links.

## Background processing and recovery

The existing minute-by-minute `/api/social-sync/` cron handles generation independently of GHL transfers. It runs one generation step at a time; carousel images are saved one by one. Users can leave the page and return to generation history.

Paid requests disable automatic SDK retries. Plans and generated assets are saved before subsequent steps. Revision claims and leases prevent duplicate execution. Interrupted starts with an unknown provider outcome are held for checking rather than repeated. Failed image/plan jobs with a saved plan or asset offer **Resume saved generation** without starting another paid generation.

The requesting account and AI permission are checked again in the worker. Media jobs reject stale drafts. Posts cannot be submitted while media generation is active. No generation job approves content, schedules posts or creates GHL records. Legacy video jobs are stopped before any provider call.

## Verification

`node --test tests/social-creative.test.mjs tests/social-schedule.test.mjs tests/social-delivery.test.mjs tests/social-connection-check.test.mjs tests/library-permissions.test.mjs tests/staff-approval-queue.test.mjs`

Run `npm run build` and the existing link checks before release. Live validation must confirm an actual completed provider generation and a saved private asset; mocked provider tests alone do not confirm account credit or model access.
