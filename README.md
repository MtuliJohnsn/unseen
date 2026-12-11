# Unseen

Connect before you reveal.

An adults-only, text-first social discovery platform. Free basic chat; optional Plus membership proposed at $3.99/month. No voice or video. Ads and live payments disabled initially.

## Architecture
React + TypeScript frontend, Cloudflare Workers and Durable Objects for matching and chat, D1 for accounts, private R2 for photos. Stripe test mode for future subscriptions. Target free-tier hosting; no paid provisioning without approval.

## Launch gates
- Real matching and messaging; no fake users.
- Reporting, blocking, age safeguards, rate limits and moderation.
- Photo consent, metadata removal, private storage and moderation before enabling uploads.
- Server-side subscription verification and secure secrets.
- Privacy policy, terms, deletion and security testing.

Separate deployment at unseen.habari.uk; do not modify existing Habari or Dela services.

Current status: initial project foundation only; not a working chat service.
