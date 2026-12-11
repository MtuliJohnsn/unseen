# Guest beta acceptance tests

Keep GUEST_BETA disabled for public deployment until safeguards are tested. Use an isolated staging deployment with its own Turnstile hostname and secrets.

- Health endpoint shows configured verification and moderation.
- Invalid or replayed Turnstile token rejected; missing age confirmation rejected.
- Cross-origin and unauthenticated sockets rejected.
- Two separate browsers match and exchange messages; disconnect clears both views.
- Report appears in guest moderation queue; block prevents rematch with same identity.
- Verify session issuance rate limits, durable blocking, report review and suspension before public release (not implemented fully yet).
- Photos and payments remain disabled.
