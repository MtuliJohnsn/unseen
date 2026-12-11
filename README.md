# Unseen

Connect before you reveal. Free adults-only text-first social discovery.

**Real-time 1:1 chat** with optional photo sharing (max 2 photos per sender, only after the other person accepts).

Production domain: https://unseen.habari.uk

## Features

- Anonymous real-time matching over WebSockets
- Country preference filtering
- Text messages + typing indicators
- **Photos**: sender requests → recipient accepts → up to 2 JPEG photos
- Block / Report
- Rate limiting and session tokens
- Age confirmation (18+)

## How photos work

1. Either person clicks **Photo** → the other gets a consent prompt.
2. If they accept, the requester can send up to **2** photos in that conversation.
3. Photos are compressed client-side to JPEG and sent over the existing WebSocket (no separate upload service yet).

## Deploy

```bash
npm i -g wrangler
wrangler secret put SESSION_SECRET   # required, ≥32 characters
# optional:
wrangler secret put TURNSTILE_SECRET
wrangler secret put ADMIN_SECRET
wrangler deploy
```

Assets are served from `./public`.

## Local

```bash
wrangler dev
```

Open the local URL → Chat → confirm age → Start chatting.

## Tests

```bash
node --experimental-default-type=module --test tests/*.test.mjs
```
