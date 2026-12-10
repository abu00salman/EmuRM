# Library Manager — phase 1 (#28)

Independent Worker with a private R2 bucket and D1 metadata. No existing player, shader, controls or production Worker changes.

## Provisioning (not performed yet)
Create a private R2 bucket and dedicated D1 database in Cloudflare. Keep public bucket access disabled. Create a separate Worker configuration using index.mjs as main and bindings DB (D1) and ROMS (R2). Set ALLOWED_ORIGINS to the exact approved frontend origins. Set LIBRARY_ADMIN_TOKEN with wrangler secret put; use a random 32+ character value, never commit or expose it in frontend code. Apply schema.sql to the database before deploying. Use a staging Worker first.

## API
GET /api/library?q=&console=&limit=&offset= — public catalog only.
GET /api/library/:id/rom — public ROM only.
GET /api/admin/games — authenticated review.
POST /api/admin/import — multipart fields file, title, console, source, license, rightsEvidence. Bearer token required. Each upload creates a draft. Limit 16 MiB; first-phase cartridge formats only.
POST /api/admin/games/:id/publish — JSON {"confirmDistributionRights":true}, after review of evidence.
POST /api/admin/games/:id/unpublish — revoke future access; already downloaded bytes cannot be recalled.

## Verification
Run node --test library-worker/index.test.mjs. These are initial unit tests, not live R2/D1 integration tests. Use authorized homebrew for staging tests.

## Remaining work
Frontend catalog and authenticated administrator dashboard, batch/folder/ZIP imports with bounded extraction and per-file results, metadata DAT matching, covers, private libraries, sync, durable upload retries, deletion/orphan reconciliation, full format validation and staging browser tests. The current format sniffing is preliminary and does not establish playability. Add rate limits and robust request body bounds before public deployment. Do not merge or deploy as a complete implementation of #28. Existing player integration should reuse importUrl and the existing local game ID route, preserving saves and controls. No ROMs are included.
