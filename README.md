# Unseen

Connect before you reveal. Free adults-only text-first social discovery. No subscriptions, voice or video. Future advertising only.

Cloudflare Workers and Durable Objects power the chat prototype. All country filters are free. Photo sharing is planned free with two photos per sender per conversation, recipient consent and moderation. Persistent inbox and photo delivery are not implemented. Public guest access stays gated until security and moderation tests pass. No paid services without approval.

**Production domain:** https://unseen.habari.uk

## Status

- Real-time 1:1 text matching over WebSockets (guest + private test modes)
- Country preference filtering, block/report, rate limits, session tokens
- Turnstile + age confirmation for guest access
- Photo transfer (JPEG, consent + 2-photo cap) behind feature flag (`PHOTO_TEST`)
- Interest / mood collected on the client and sent with join (available for future matching)
- Stripe membership primitives exist but are not wired into the worker yet

## Local / deploy notes

- Assets are served from `./public` (see `wrangler.toml`).
- Set secrets in the Cloudflare dashboard: `SESSION_SECRET`, `TURNSTILE_SECRET`, `ADMIN_SECRET`, and (for private testing) `TEST_ACCESS_SECRET`.
- `GUEST_BETA` and `TEST_MODE` default to `false` in the repo. Enable only on staging or after checklist items pass.
- Run policy tests: `node --experimental-default-type=module --test tests/*.test.mjs`

See `docs/` for guest access, launch checklist, and release setup.
