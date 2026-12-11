# Release setup

## Stripe
Create a test recurring USD 3.99 monthly price. Configure STRIPE_SECRET_KEY, STRIPE_PRICE_ID and STRIPE_WEBHOOK_SECRET in runtime settings. Do not enable live payments. membership.js contains primitives only; authenticated durable accounts, checkout endpoint, idempotent webhook persistence and cancellation handling are still required.

## Photos
Create a private R2 bucket only after reviewing free-tier limits and billing requirements. Never expose a public bucket. photo-policy.js is a policy primitive, not an upload endpoint. Implement verified entitlements, conversation IDs, consent, image decoding and metadata removal, moderation, authorized retrieval and expiration before activation.

## Inbox
Requires persistent authenticated accounts, conversation membership checks, message retention and deletion. Not implemented.

## Launch
Keep GUEST_BETA disabled until security and moderation acceptance tests pass. Add unseen.habari.uk as a Worker custom domain in Cloudflare and add it to the Turnstile hostname list. Do not change apex or Dela DNS. Verify HTTPS and redirects. No paid services without approval.
