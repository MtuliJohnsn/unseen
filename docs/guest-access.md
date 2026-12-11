# Guest access setup

Create a free Cloudflare Turnstile widget in Managed mode. Add unseen.mtulijohnsn.workers.dev as an allowed hostname; add unseen.habari.uk only when connected. Store the secret as TURNSTILE_SECRET in Worker runtime secrets, never in GitHub. The site key is public and may be used in frontend configuration. Use action guest_chat. The existing turnstile.js verifier checks hostname and action.

Public guest sessions remain disabled until token verification is wired into session issuance, issuance is rate limited, stable blocking and moderation review are implemented, and two-browser abuse and messaging tests pass. Keep private test access separate. No paid services required for widget setup.
