# Marine Video Portal

A private, invite-only video portal built with **Next.js 16** (Pages Router) and
hosted on **Vercel**. Approved viewers sign in, browse a curated library, and
watch videos through signed, time-limited playback tokens. Admins upload and
organize videos, manage who has access, and share individual videos with
specific people through private, expiring links.

Videos are never public: every play uses a fresh **bunny.net embed token**
generated per request, and the app itself never stores or serves video files
directly. See [CHANGELOG.md](CHANGELOG.md) for release notes and
[FEATURES.md](FEATURES.md) for a full feature catalog.

- **Framework:** Next.js 16 (Pages Router) · React 19
- **Auth:** Auth0 (`@auth0/nextjs-auth0` v4)
- **Video:** bunny.net Stream (TUS uploads, tokenized embeds)
- **State:** Upstash Redis (via Vercel Storage)
- **Email:** Resend · **Notifications:** Web Push (VAPID) · **Monitoring:** Sentry

### What viewers get

The short version; [FEATURES.md](FEATURES.md) has the detail and the known gaps.

- **Watching** — resume where you left off, chapters that seek, a transcript
  in every language bunny.net produced, and a link to any moment (`?t=`).
- **Finding** — search across titles, notes and what was said, reaching the
  whole library; by passage ("Philippians 2" finds "Phil 1:27–2:11"), by word
  form ("baptism" finds "baptized"), and **Browse by book**.
- **Keeping** — My List, continue-watching, a full watch history, and a
  private podcast feed.
- **Responding** — rate a video (only you see your vote) and **comment** under
  it (others see your name, never your email).
- **When** — videos can be scheduled, repeat weekly ("Sundays 09:00–13:00"),
  or open early for one group.

---

## How access works

Every request resolves to one of these states, compared by normalized
(lowercased, trimmed) email:

| State | Who | What they see |
| --- | --- | --- |
| **Anonymous** | Not signed in | Redirected to Auth0 login |
| **Signed in, not verified** | `REQUIRE_VERIFIED_EMAIL` is on and the claim isn't true | A "verify your email" message — no video data, no role lookup |
| **Signed in, not approved** | Authenticated, no viewer record and no role | A "not approved yet" message with a **Request access** button — no video data |
| **Viewer** | On the viewer list in Redis | Watch pages, resume, notifications, and the library — the whole library, or just their groups' videos if any of their groups is restricted |
| **Manager** | Role `manager` in Redis | Everything a viewer sees (unscoped), plus the Videos, Shares, Activity and Analytics tabs of `/admin` |
| **Admin** | Role `admin` in Redis, or listed in `ADMIN_EMAILS` | Everything, including the Viewers, Groups and Settings tabs |

### Roles

Roles are **admin-defined**. There is no fixed viewer/manager/admin ladder: an
owner builds roles out of a catalog of 13 capabilities (`lib/capabilities.js`)
in **`/admin` → Roles**, and assigns any number of them to a person, whose
permission is the union.

| Group | Capability | What it allows |
| --- | --- | --- |
| Videos | `videos.read` | View the video list |
| | `videos.manage` | Rename, delete, reorder, schedule, chapters, notes, collections |
| | `videos.upload` | Upload new videos |
| Viewers | `viewers.read` | View the approved viewer list and access requests |
| | `viewers.manage` | Add, remove and tag viewers; approve access requests |
| Shares | `shares.read` | View share links |
| | `shares.manage` | Create, resend, extend and revoke shares |
| Insight | `analytics.read` | Analytics and viewer activity |
| | `audit.read` | The activity log |
| | `broadcast.send` | Push broadcasts |
| Admin | `settings.manage` | Settings, palette, cleanup, public links |
| | `groups.manage` | Groups and their membership |
| | `roles.manage` | Roles and who holds them |

Holding **any** capability grants access to the library, so a role is enough on
its own — someone need not also be on the viewer list.

Four properties make an admin-writable permission store safe, each pinned by a
test in `lib/__tests__/roles.test.js`:

1. **The catalog is closed.** Capabilities are defined in code, never in Redis.
   A hand-edited record claiming a capability that names no enforcement point
   is dropped on read and on write — it can never grant anything while looking
   as though it does.
2. **`ADMIN_EMAILS` holds everything, always**, resolved without touching
   Redis. Owners are the non-removable bootstrap set; stored data can only add
   privilege to other people, never subtract it from an owner. Demoting one is
   not merely blocked, it is structurally impossible. That is the recovery
   path: if role data is emptied or corrupted, an owner can still sign in and
   repair it. Changing that set needs an env edit and a redeploy.
3. **No self-escalation.** You may only create, edit, delete or assign a role
   whose capabilities you already hold yourself. Both directions are checked —
   granting upward, and *stripping* a role you could not have granted, since
   "demote the person above me" is escalation too. This is what makes handing
   someone `roles.manage` safe rather than equivalent to handing them
   everything.
4. **Resolution fails closed.** A non-owner whose capabilities cannot be read
   resolves to none.

Removing someone from the viewer list also clears their role assignments — a
role grants access on its own, so leaving one behind would silently keep them
in. It also **deletes what was recorded about them**: their watch history,
saved list, votes (taken back out of the totals) and comments on every video.
That happens first; if it fails, they stay on the list and you can try again.
An `ADMIN_EMAILS` owner keeps their data, since the list doesn't decide their
access.

#### Migrating from the old fixed roles

Earlier versions had three fixed roles stored as `email → "manager" | "admin"`
in the same Redis hash the role records now use. Both shapes coexist safely,
and the upgrade is handled for you:

- **Nothing breaks on deploy.** If someone's fixed-role row has not been
  converted yet, capability resolution falls back to reading it, so they keep
  exactly the access they had.
- **Converting is automatic and idempotent.** Loading the Roles tab
  materializes **Manager** and **Admin** as real, editable roles, assigns them
  to whoever held them, and clears the legacy rows. The tab reports how many
  were carried over, and how many remain.

The mapping is deliberately generous: anything someone could do before, they
can still do after. Rename, re-scope or delete those two roles afterwards like
any other.

#### Staff limited to certain groups

A person's **roles** decide what they can do; an optional **group limit**
decides where. Set it from the Viewers tab's role dialog ("Limit to certain
groups", restricted groups only). With a limit, every capability reaches only
those groups, their members, and the videos those groups can watch — on the
admin page, and in the library, where a limited staff member sees what their
groups see rather than everything. The page header says "Limited to …".

| With a limit | They can | They can't |
| --- | --- | --- |
| Videos | Edit, schedule, transcribe and share their groups' videos; set publish windows for their own groups | Move videos between collections, reorder the homepage, create or delete collections |
| Uploads | Upload; each upload is granted to their groups (all of them, or the ones ticked) | Grant an upload to another group, or put it in a collection |
| Deleting | Delete a video only their groups can see | Delete a video another group can also see |
| Viewers | Add people **into one of their groups** (in the same write as the approval); tag and take out their own people | See anyone outside their groups; take someone out of their last restricted group; remove someone who is also in another group or holds a role |
| Groups | Change who is in their groups | Create, delete or re-scope any group — a limit *is* what its groups can watch |
| Never | | Settings, roles, the activity log, broadcasts — these are portal-wide, so a limit strips them |

Rules that keep it from leaking: an owner (`ADMIN_EMAILS`) can never be
limited; only someone holding `roles.manage` sets a limit, and nobody limited
can hold it; a limit naming only deleted or unrestricted groups means **no
groups**, never the whole portal; a Redis failure reading it denies access. A
viewer in no restricted group sees the whole library, so a limited person can
never leave anyone in that state. Limits are stored in
`fablevideo:user:scope`; the rules are `lib/staffScopeRules.js`.

### Groups

A group is a viewer tag with rules attached (**`/admin` → Groups**). Membership
is still the tag itself, edited from the Viewers tab, so every tag that existed
before groups shipped keeps working unchanged. A group may optionally be
**restricted** to an explicit list of videos:

- A tag with no group record, or a group left unrestricted, is a plain label —
  it grants and restricts nothing.
- A member of a **restricted** group sees only that group's videos.
- Belonging to several groups means the **union of the restricted ones**. An
  unrestricted group never widens a restricted one back to the full library,
  so a stray extra tag can't defeat a restriction.
- Staff see the whole library — unless their roles carry a group limit (see
  "Staff limited to certain groups" above), in which case they see what those
  groups see.

Scoping is enforced **server-side** on the library fetch, `/api/videos`,
`/api/collections`, continue-watching, and the watch page itself, which returns
404 for an out-of-scope video before any embed token is minted. Hiding a video
from a list is not access control. Share links are unaffected: they are an
explicit per-recipient grant that stands on its own.

Approval and role resolution **fail closed** — if Redis is unreachable, the
caller is treated as unapproved and unprivileged rather than accidentally
granted access, and a viewer whose group scope can't be resolved sees nothing
rather than everything. `/admin` is gated server-side (anyone without a staff
role is redirected before any UI is sent), and every `/api/admin/*` route
re-checks its own required capability independently of the page-level gate.

> Because access is by email identity, keep Auth0 **sign-ups disabled** (or
> require verified email) so nobody can self-register as an approved or admin
> address. Centralized identity logic lives in `lib/auth.js`.

- Visiting the site requires logging in via Auth0.
- Only **approved viewers** (managed live by an admin) see the video library. Everyone else sees a clear "not approved" message after logging in.
- The homepage shows the library — as a **thumbnail grid** when thumbnails are configured, otherwise a title list — with **search**, **collection filters**, and a **Continue watching** strip that resumes videos where the viewer left off. It's paginated and capped at an admin-controlled count.
- Clicking a video opens a watch page that plays it in a tokenized bunny.net embed and remembers playback position.
- Admins manage everything from a tabbed **`/admin`** panel: upload videos, organize the library, manage viewers, roles, groups and share links (with one-click **email delivery**), adjust the site's color palette, and view analytics and an activity log. **Managers** get the same panel minus the Viewers, Groups and Settings tabs.
- `/admin` is gated **server-side** (redirects anyone without a staff role before any UI is sent) and every `/api/admin/*` route independently returns `403` unless the caller holds that route's capability.
- The portal is an **installable PWA** — visitors can add it to a home screen and launch it standalone. A minimal service worker (`public/sw.js`) caches only the static app icons; it never caches Auth0, `/api/*` responses, or signed video/thumbnail URLs.
- **Push notifications** (optional) — approved viewers can opt in with a "Notify me" button. They're notified automatically when a new video becomes ready, and admins can send a manual broadcast from the Settings tab. Requires VAPID keys (see env vars); inert without them.



---

## Tech stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 (Pages Router), React 19 |
| Hosting | Vercel |
| Video | bunny.net Stream (tokenized embeds, TUS resumable upload, collections, statistics) |
| Auth | Auth0 (`@auth0/nextjs-auth0` v4 — routes mounted at `/auth/*` via `proxy.js`) |
| Data | Upstash Redis (`@upstash/redis`) via Vercel Storage |
| Email | Resend REST API (share-link delivery; no SDK dependency) |
| Rate limiting | `@upstash/ratelimit` (sliding window, fails open) |
| Notifications | Web Push (`web-push`, VAPID) |
| Error monitoring | Sentry (`@sentry/nextjs`), opt-in |
| Uploads | `tus-js-client` (browser → bunny.net) |
| Playback resume | `player.js` |
| Tests / CI | Vitest + GitHub Actions (lint + test + build) |

---

## Getting started

### Prerequisites

- Node.js **20.9+** (CI builds on Node 22)
- An [Auth0](https://auth0.com/) application (Regular Web App)
- A [bunny.net](https://bunny.net/) Stream video library
- An [Upstash Redis](https://upstash.com/) database (or Vercel KV)

Node/npm are **not required** to deploy (Vercel installs everything), but they're
handy for local work and verification.

```bash
npm install       # install dependencies
npm run dev       # local dev server at http://localhost:3000
npm run lint      # ESLint (flat config, next/core-web-vitals)
npm test          # Vitest smoke tests
npm run build     # production build
```

You'll need the environment variables below in a local `.env.local` to run
against real services. There is **no committed lockfile** by design — local
installs, CI, and Vercel each resolve dependencies fresh against the caret
ranges in `package.json`.

---

## Environment variables

All configuration is through environment variables — there are no config files
or feature flags. Set them in `.env.local` locally, or in **Vercel → Settings →
Environment Variables** for deploys. **After adding or changing any variable,
redeploy** — changes only apply to new deployments.

### Required

| Key | Description |
| --- | --- |
| `AUTH0_SECRET` | Random 32-byte hex string encrypting the session cookie. Generate with `openssl rand -hex 32`. |
| `APP_BASE_URL` | Exact site URL, e.g. `https://your-app.vercel.app` (no trailing slash). |
| `AUTH0_DOMAIN` | Auth0 tenant domain **without** `https://`, e.g. `your-tenant.us.auth0.com`. |
| `AUTH0_CLIENT_ID` | From the Auth0 application settings. |
| `AUTH0_CLIENT_SECRET` | From the Auth0 application settings. |
| `ADMIN_EMAILS` | Comma-separated admin emails, e.g. `you@example.com,other@example.com`. |
| `BUNNY_LIBRARY_ID` | bunny.net Stream library ID. |
| `BUNNY_API_KEY` | bunny.net Stream library API key (uploads, video CRUD). |
| `BUNNY_TOKEN_AUTH_KEY` | bunny.net library's Embed View Token Authentication key (Security tab). |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Auto-injected when a Redis/Upstash database is connected via Vercel's Storage tab (`UPSTASH_REDIS_REST_URL` / `_TOKEN` also accepted). |

> **Redis credentials are matched by suffix.** If a Vercel project has more than
> one storage integration connected, Vercel prefixes the injected names with the
> store's name (e.g. `fablevideo_KV_REST_API_URL`); the app resolves any variable
> *ending in* the expected name automatically — no action needed beyond
> redeploying after the store is connected.

> **Upgrading from an older deployment?** `@auth0/nextjs-auth0` v4 renamed
> `AUTH0_BASE_URL` → `APP_BASE_URL` and `AUTH0_ISSUER_BASE_URL` → `AUTH0_DOMAIN`
> (no scheme), and the auth routes moved from `/api/auth/*` to `/auth/*` — update
> the callback/logout URLs in the Auth0 dashboard.

### Optional — thumbnails

Without these, the homepage falls back to a title list.

| Key | Description |
| --- | --- |
| `BUNNY_CDN_HOSTNAME` | Library CDN/pull-zone host (e.g. `vz-xxxx-xxx.b-cdn.net`). **Required for thumbnails.** |
| `BUNNY_CDN_TOKEN_KEY` | Pull zone's URL Token Authentication key. Only needed if it differs from `BUNNY_TOKEN_AUTH_KEY` and "Block Direct URL File Access" is on. |

### Optional — email delivery of share links

Without these, sharing still works — admins copy links and send them manually.

| Key | Description |
| --- | --- |
| `RESEND_API_KEY` | Resend API key. Together with `EMAIL_FROM`, enables automatic emailing of share links. |
| `EMAIL_FROM` | Sender, e.g. `Marine Video Portal <videos@yourdomain.com>`. The domain must be verified in Resend. |
| `EMAIL_REPLY_TO` | Optional reply-to address. |
| `SITE_NAME` | Starting portal name, used until an admin sets one in **Settings → Site name** (default "Marine Video Portal"). Applies to the header, page titles, and emails. |

### Optional — push notifications

Inert until both VAPID keys are set. Generate them with
`npx web-push generate-vapid-keys`.

| Key | Description |
| --- | --- |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | VAPID public key (browser-safe). |
| `VAPID_PRIVATE_KEY` | VAPID private key (**secret** — server only, never `NEXT_PUBLIC_`). |
| `VAPID_SUBJECT` | Optional `mailto:`/`https:` contact sent to push services (defaults to `APP_BASE_URL`). |

> **iOS only delivers push to the PWA once it's installed to the Home Screen**
> (iOS/iPadOS 16.4+).

### Optional — scheduled transcript collection

| Variable | What it does |
| --- | --- |
| `CRON_SECRET` | Switches on the daily job (`/api/cron/daily`: event reminders, the weekly email, the backup) and `/api/cron/transcripts`, the scheduled job that collects finished transcriptions. 16+ random characters (**secret**); Vercel sends it to the job as `Authorization: Bearer …` on every run. Unset, blank or shorter → the route answers 404 and transcripts are collected only when an admin opens the Videos tab. |

The schedule lives in `vercel.json` and is **daily** (`0 6 * * *`, UTC),
because Vercel's Hobby plan refuses to deploy a cron that runs more often. On
Pro, change it to `*/15 * * * *` so transcripts appear within a quarter of an
hour. The route sits outside `proxy.js`, so geo enforcement and sessions never
see it; the secret is its only gate.

### File storage, backups, audio, AI and Android

All optional; each feature stays hidden or says what is missing until its settings are there.

| Variable | What it does |
|---|---|
| `BUNNY_STORAGE_ZONE` | Name of a bunny **Storage** zone (not the Stream library). With the key, switches on handout uploads. This portal keeps to the folder `fablevideo/`, so portals can share a zone. |
| `BUNNY_STORAGE_KEY` | The zone's password (**secret**), under *FTP & API access*. |
| `BUNNY_STORAGE_HOST` | The host shown there, if the zone is not in the default region (`storage.bunnycdn.com`). |
| `BACKUP_KEY` | 16+ characters (**secret**). Switches on the weekly encrypted backup, together with storage and `CRON_SECRET`. **Keep a copy outside the portal: without it no backup can be opened.** |
| `BUNNY_AUDIO_HOSTNAME` | Host of a pull zone connected to the storage zone; serves the audio files. |
| `BUNNY_AUDIO_TOKEN_KEY` | That pull zone's token authentication key (**secret**). Required: turn token authentication **on** first, because the same zone holds the handouts and backups. |
| `ANTHROPIC_API_KEY` | (**secret**) Switches on *Ask the library* and summary drafts. |
| `AI_MODEL` | Another Claude model. Default `claude-opus-5-6`, which needs 30-day data retention; an organization with zero data retention should set `claude-opus-5-5`. |
| `AI_DAILY_LIMIT` | AI uses a day for the whole portal (a question or a draft). Default 200. |
| `ANDROID_APP_ID`, `ANDROID_CERT_SHA256` | Package name and signing certificate fingerprint(s) of a packaged Android app. Publishes `/.well-known/assetlinks.json`; 404 without both. |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_STREAM_TOKEN` | Account id and an API token that can edit Stream (**secret**). Fetches recordings of events streamed by Cloudflare. |
| `VIMEO_TOKEN` | A Vimeo access token that may read your private videos and their files (**secret**). Vimeo gives files only to some paid plans. |
| `PEER_PORTALS` | The linked portals, as `Name\|https://address, Name\|https://address`. The same list can be used in each; a portal leaves itself out. |
| `PEER_SECRET` | 32+ random characters (**secret**), **the same in every linked portal**. Whoever has it can act as an owner in all of them. |
| `VOYAGE_API_KEY`, `VOYAGE_MODEL` | A Voyage AI key (**secret**), which turns on searching by meaning. The model is `voyage-4` unless set; after changing it, press *Start over* in Tools. |
| `STRIPE_SECRET_KEY` | Your Stripe secret key, or a restricted one (**secret**), which makes giving possible. |

### Optional — podcast feed

| Variable | What it does |
| --- | --- |
| `BUNNY_MP4_HEIGHT` | Which MP4 fallback rendition the podcast feed serves (default `720`). Must be a height your bunny.net library actually generates. |

The feed also requires `BUNNY_CDN_HOSTNAME` (shared with thumbnails) and
`APP_BASE_URL`, plus **MP4 Fallback** enabled on the bunny.net library — see
"Podcast feed" below. Without these, the feature is inert: subscribers get a
valid but empty feed rather than an error.

### Optional — geo-location whitelist

`GEO_WHITELIST` and `ADMIN_GEO_WHITELIST` are lists only — each is inert
until its matching enforcement toggle is switched on from the admin
**Settings** tab (both toggles default off, and are Redis-backed like other
admin settings). Restricting either list to env vars, rather than making
them admin-editable too, means an admin can always fix their own access by
editing Vercel's env vars and redeploying, even if the site (or the admin
panel specifically) is currently blocking them. `ADMIN_GEO_BYPASS_EMAILS`
has no toggle — it always applies once set.

| Key | Description |
| --- | --- |
| `GEO_WHITELIST` | Comma-separated ISO 3166-1 alpha-2 country codes, e.g. `US,CA`. When enforcement is on, restricts the **entire site** (including login) to these countries. |
| `ADMIN_GEO_WHITELIST` | Same format. When its own enforcement toggle is on, a visitor from one of these countries always gets through, regardless of `GEO_WHITELIST` — a safety valve for an admin traveling somewhere the main whitelist doesn't cover. |
| `ADMIN_GEO_BYPASS_EMAILS` | Comma-separated admin emails, e.g. `admin@example.com,second@example.com`. A signed-in visitor whose email is on this list always gets through, regardless of country and regardless of either toggle above. Arm this before traveling — it's a standing safety net, not an in-the-moment fix, since env var changes only take effect on redeploy. |

### Optional — require a verified email

| Key | Description |
| --- | --- |
| `REQUIRE_VERIFIED_EMAIL` | Set to `true`/`1`/`on`/`yes` (case/whitespace-insensitive) to refuse any session whose Auth0 `email_verified` claim isn't true. Unset or any other value keeps the check off. |

Access is by email identity, so an unverified address is an unproven claim to
one. With this on, an unverified session is refused everywhere — the homepage
shows a "verify your email" panel and every API route returns `403` — before
any approval or role lookup runs.

Two deliberate choices. It is **off by default**, because an existing portal's
viewers predate the check and Auth0 connections differ in whether they populate
the claim at all; turning it on unannounced would lock real people out. And a
**missing** claim counts as unverified, so a connection that simply doesn't send
the field can't silently disable the check.

`ADMIN_EMAILS` addresses are exempt, for the same reason they can't be demoted
from the UI: they're the recovery path. If you switch this on and your own claim
turns out to be missing, you can still sign in and switch it back off.

> This is a complement to, not a replacement for, keeping Auth0 **sign-ups
> disabled** — see the Security notes below.

### Optional — Query Monitor (performance panel)

A single env var turns on an in-app performance panel (in the spirit of the
WordPress `query-monitor`/`wp-memory-usage` plugins): a small floating widget,
visible to signed-in users, reporting Redis query count/time, outbound
third-party API calls (bunny.net, Resend, web-push) count/time, the page's
server-render cost, client render time, and process memory/uptime for the
current view — click it to expand a per-request breakdown.

| Key | Description |
| --- | --- |
| `QUERY_MONITOR_ENABLED` | Set to `true`/`1`/`on`/`yes` (case/whitespace-insensitive) to turn the panel on. Unset or any other value keeps it off. |

Deliberately **one** server-side var, not a server + `NEXT_PUBLIC_` pair: the
browser learns whether the monitor is on at runtime from `/api/monitor`
(which 404s outright when the flag is off, and requires a signed-in session
otherwise — process stats are never exposed to a logged-out visitor). That
also means flipping it doesn't require a rebuild — only a redeploy on Vercel,
same as any other env var change. When it's off, instrumentation is a single
cheap env-var check per Redis/API call and nothing else; call sites are
otherwise untouched.

### Optional — branding & monitoring

| Key | Description |
| --- | --- |
| `NEXT_PUBLIC_SITE_NAME` | Alternative spelling of `SITE_NAME`, kept for existing deployments. `SITE_NAME` wins if both are set, and the admin-set name wins over either. |
| `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` | Enable Sentry error capture (server / client). Inert if unset. |
| `SENTRY_ORG` / `SENTRY_PROJECT` / `SENTRY_AUTH_TOKEN` | Enable Sentry source-map upload during build. |

---

## One-time setup checklist

1. **bunny.net** — create a Stream library, enable **Embed View Token
   Authentication** (Security tab), upload videos (or upload from `/admin`
   later). Note the CDN/pull-zone hostname for `BUNNY_CDN_HOSTNAME` if you want
   thumbnails.
2. **Auth0** — create a Regular Web Application. Set **Allowed Callback URLs** to
   `https://your-domain/auth/callback` and **Allowed Logout URLs** to
   `https://your-domain` (note: `/auth/callback`, not `/api/auth/callback` — this
   is the v4 SDK path). **Disable open sign-ups** (Authentication → Database →
   "Disable Sign Ups") and add people manually under User Management → Users, so
   strangers can't self-register.
3. **Resend** (optional, for share-link emails) — create an account, verify your
   sending domain, create an API key. Set `RESEND_API_KEY` and `EMAIL_FROM`.
4. **Vercel** — import the GitHub repo, connect a Redis/Upstash database under
   Storage, add the environment variables above, deploy.
5. Log in with an `ADMIN_EMAILS` account → `/admin` → set the homepage video
   count, add approved viewers, upload/organize videos, pick a palette.

---

## Architecture

### Request flow

`proxy.js` is the Next.js 16 network boundary (the replacement for
`middleware.js`). It mounts the Auth0 routes (`/auth/login`, `/auth/logout`,
`/auth/callback`, `/auth/profile`) and keeps rolling sessions alive on every
request. Its matcher covers all traffic except static and PWA assets, so
sessions refresh on ordinary page loads without churning the manifest, service
worker, or icons.

### Data layers

- **bunny.net** is the source of truth for videos, collections, and view
  statistics. The full video list is cached briefly (a few seconds) per warm
  serverless instance so that search, filtering, and pagination don't re-fetch
  the whole library — any admin mutation invalidates that cache immediately.
- **Redis** (prefix `fablevideo:`) holds all app-owned state: approved viewers,
  roles, groups, access requests, video schedules, per-video chapters and
  sermon notes, the public-video flags, podcast feed tokens, the site name, last-seen timestamps, the custom homepage
  order, site settings, the theme, per-viewer playback progress, share
  records, the audit log, rate-limit counters, and push subscriptions.
  Everything is editable live from `/admin` without redeploying.

### Playback security

Video files are never served or linked directly, with exactly one narrow,
deliberate exception: the podcast feed's media route, which 302-redirects to a
pull-zone-signed MP4 that expires in 15 minutes, and only after it has
re-checked the caller's approval, group scope and the video's publish window.
That URL never appears in the feed document, in Redis, in a log, or in any
client bundle. Everything else — the library, share links, and the public page
— plays only through a signed embed token. Each playback uses a fresh,
time-limited embed token (`SHA256(tokenKey + videoId + expires)`) generated per
request and never stored. Thumbnails are CDN-token-signed the same way, so they
keep working with bunny.net's "Block Direct URL File Access" enabled, and they
carry the site's `Referer` so hotlink protection blocks direct/off-site access.
Uploads go straight from the admin's browser to bunny.net over signed TUS
credentials — the file never passes through the app server.

### Resilience patterns

- **Fail closed on access:** approval and share-recipient checks deny on error.
- **Fail open on infrastructure:** rate limiting and audit logging never block a
  real user if Redis hiccups.
- **Best-effort side effects:** last-seen stamps, push announcements,
  access-request notifications, and audit entries never break the action they
  accompany.
- **Additive by default:** a video with no schedule, no chapters and no notes
  behaves exactly as it did before those features existed, and a viewer in no
  group is unrestricted. A default that hides content on deploy is
  indistinguishable from an outage.

---

## Project structure

```
proxy.js                  Next.js 16 network boundary — mounts Auth0 /auth/* routes,
                          keeps rolling sessions alive (replaces middleware.js)
pages/
  _app.js                 Theme bootstrap, Inter font, idle-timeout mount
  _document.js            No-flash palette script (applies cached theme pre-paint);
                           resolves the live site name server-side for the
                           apple-mobile-web-app-title meta tag
  index.js                Homepage — thumbnail grid/list, search, collections, continue-watching
  activity.js             "My activity" — per-viewer full watch history (server-gated)
  admin.js                Tabbed admin panel (server-gated) — Videos/Viewers/Shares/Settings/Activity/Analytics/Tools
  api/
    videos.js             Page of videos for approved viewers (rate-limited)
    collections.js        Collection list for the homepage filter (approved viewers)
    progress.js           Per-viewer playback progress / watch history (continue-watching + full history)
    theme.js              Public GET palette; admin POST to update it
    manifest.js           Public GET — the PWA manifest, generated from the
                           live site name; rewritten from /manifest.webmanifest
                           in next.config.js
    search.js             Whole-library search (titles, notes, transcripts in every language)
    passages.js           Browse-by-book index for the homepage
    mylist.js             The viewer's saved queue (My List)
    rating.js             The viewer's own 👍/👎 on one video
    comments.js           Comments under a video — list / add / delete (gated like watching)
    series.js, my-notes.js, watched.js, required.js, live.js, digest.js,
    search-moments.js, comment-report.js, browse.js, handouts.js, course.js, groups.js,
    live-chat.js, language.js, ask.js, media.js, nav.js, watch-extras.js
                          Viewer routes of lib/features (below)
    playlists.js, picks.js, plans.js, together.js, live-ask.js, checkin.js
                          Viewer routes of lib/features (below)
    peer.js               Signed requests from a linked portal; 404 to everyone else
    prayer.js, outline.js, serving.js, follow-up.js, meaning.js, voice.js, giving.js, kids-mode.js
                          Viewer routes of lib/features (below)
    kids.js               The only route that answers in children's mode
    cron/media.js         What the clips and voices workflow asks for and reports
    cron/daily.js         Event reminders, the weekly email, the weekly backup (CRON_SECRET)
    cron/audio.js         What the nightly audio workflow asks and reports (CRON_SECRET)
    assetlinks.js         /.well-known/assetlinks.json for a packaged Android app; public
    unsubscribe.js        Stops the weekly email from its signed link — no session, POST only
    transcript/[id].js    One video's transcript, gated like the watch page
    feed/[token].js       Private podcast feed (RSS); feed/[token]/[file].js is episode art
    feed-token.js         The viewer's own feed link — create / rotate
    access-request.js     "Request access" for a signed-in, unapproved person
    app-icon/[size].js    The admin-set app icon (PNG only), or the built-in one
    cron/transcripts.js   Scheduled job: collect finished transcriptions (CRON_SECRET)
    push/subscribe.js     Register/remove a viewer's Web Push subscription
    share-track.js        Real-playback events (play/progress/ended) for one share link
    admin/
      videos.js           List (ordered) / rename / set-collection / delete (announces new-ready videos)
      notify.js           Manual admin push broadcast (rate-limited)
      viewers.js          List (with last-seen) / add (single or bulk) / remove
      settings.js         Homepage video count + email/push status
      order.js            Custom homepage video order
      share.js            Create a private share link (rate-limited, auto-emails recipient;
                           attaches to/creates the recipient's bundle)
      share-bulk.js        Bulk-create one link per video x recipient pair (rate-limited)
      video-shares.js      Per-video "Private list" — list/add/remove people, scoped to
                           shares the list itself created (add skips existing list
                           members; remove revokes immediately; rate-limited on add)
      share-extend.js      Extend one or more links' expiry in place (single or bulk)
      share-email.js      Send/resend the email (single or bulk; bundle-consolidated if bundled)
      shares.js           List / revoke (soft) / restore / permanently delete share links, single
                          or bulk (view/playback stats, emailed status)
      upload.js           Create Bunny video + signed TUS auth (rate-limited)
      collections.js      Create / list / delete collections
      transcribe.js       Queue a transcription, fetch captions, read suggested chapters
      rating-recount.js   Rebuild every rating total from the votes
      app-icon.js         Upload / reset the app icon
      groups.js           Groups, restrictions and membership
      roles.js            Custom roles and who holds them
      access-requests.js  Approve / deny access requests
      public-videos.js    Mark a video watchable without an account
      cleanup.js          Stale-data cleanup
      audit.js            Recent admin actions
      analytics.js        Views, watch time, 30-day chart, most-watched
  watch/
    video/[id].js         Plays a library video for an approved viewer (resumable)
    [shareId].js          Plays a video via a private share link (forced login + email match)
    bundle/[bundleId].js  Lists everything currently shared with one recipient (same gate)
    public/[id].js        A public video — no account, one video, default deny
components/
  AppShell.js             Header/layout shell
  PushToggle.js           "Notify me" opt-in button (Web Push subscribe/unsubscribe)
  IdleTimeout.js          30-minute inactivity auto sign-out
  ResumablePlayer.js      Wraps the Bunny embed via player.js for resume + progress
  ShareTrackedPlayer.js   Wraps the Bunny embed via player.js for share-link playback tracking
  ShareGateMessage.js     Shared "link/bundle isn't available" card (share + bundle pages)
  TranscriptPanel.js      Transcript under the player — language picker, click-to-seek
  Comments.js             Comments under a video (loaded after the page renders)
  RatingButtons.js        The viewer's own 👍/👎
  SaveToListButton.js     Save to / remove from My List
  WatermarkOverlay.js     Viewer-email watermark over the player
  QueryMonitor.js         Opt-in performance panel
  icons.js                Inline SVG icons
lib/
  auth0.js                Auth0 v4 client (session handling)
  auth.js                 Email normalization + the ADMIN_EMAILS bootstrap seed (isEnvAdmin)
  capabilities.js         Capability catalog + pure policy — storage-free, client-safe
  roles.js                Redis-backed custom roles, assignments, resolveAccess
  roleMigration.js        Carries fixed-role rows onto the custom-role model
  groups.js               Viewer groups: per-video allowlists over the existing tags
  accessRequests.js       Self-serve access requests (queue only — never grants)
  schedule.js             Per-video publish/expiry windows, weekly repeats, per-group windows
  publicVideos.js         The one no-login flag: default deny, fails CLOSED on error
  feedTokens.js           256-bit podcast-feed tokens (identity claim only)
  feedAccess.js           Re-resolves feed entitlement on EVERY fetch
  podcast.js              RSS 2.0 + iTunes feed builder — pure, storage-free
  bunnyMedia.js           Signed short-lived CDN MP4 urls (podcast enclosures only)
  chapters.js             Chapter parsing/formatting — pure, storage-free, client-safe
  notes.js                Sermon-notes cleaning + the search predicate (pure, client-safe)
  videoMeta.js            Redis storage for chapters and notes, and the per-video cleanup on delete
  captions.js             VTT parsing and transcript matching (pure)
  captionsStore.js        Transcripts in every language, the pending-collection queue, its lock
  transcribeQueue.js      Which queued transcriptions to check, and when to give up (pure)
  transcriptCollect.js    Collects finished transcriptions (admin list + scheduled job)
  cronAuth.js             CRON_SECRET check for scheduled-job routes
  aiChapters.js           Suggested chapters from bunny.net — proposed, never stored
  search.js               Whole-library search matching (pure, shared with the homepage)
  scripture.js            Reads Bible passages out of text; passage overlap (pure)
  stem.js                 Word stems for search ("baptism" / "baptized") (pure)
  timestampLink.js        ?t= links to a moment (pure)
  mylist.js               My List rules (pure)
  ratings.js              Rating rules — votes are per viewer, totals hold no identity (pure)
  ratingScripts.js        Lua scripts that write a vote and its totals in one step
  comments.js             Comment rules: text, display name, who sees an email (pure)
  commentsStore.js        Comments per video (Redis; cap enforced by a Lua script)
  portal.js               What lib/features needs from this portal: access, library, groups, mail
  features/               Series, notes, required viewing, live events, weekly email, spoken passages,
                          transcript corrections, exports, backup, tags, handouts, courses, group pages,
                          live chat, listening, languages, AI. The same files in all three portals.
  appIcon.js              Admin-set app icon: PNG-only validation (pure)
  uploadGrants.js         Groups ticked at upload time
  params.js               Request-parameter readers that reject wrong types
  geo.js                  Geo whitelist decisions; geoBlockedPage.js is the block page
  monitor.js              Query Monitor (opt-in); monitorClient.js is its browser half
  accessRequestNotify.js  Best-effort email/push to whoever can action a new request
  siteName.js             Site-name resolution + page-title/short-name helpers (pure, client-safe)
  guard.js                API guards: requireUser / requireAccess / requireCapability
  bunny.js                Bunny API: videos, collections, TUS signing, signed embed
                          URLs, thumbnail URLs (token-signed), statistics
  redis.js                Upstash Redis connection + key prefix helper k()
  store.js                Settings, viewers, order, theme, progress (Redis-backed)
  shares.js               Share-link records (app-level expiry + grace-window TTL), view/
                          playback tracking, extend, soft revoke/restore, permanent delete
  bundles.js              One-bundle-per-recipient grouping (ids only, always read live)
  email.js                Resend delivery + share/bundle/access-request email templates
                          (inert until configured)
  push.js                 Web Push subscriptions, broadcast + addressed send, new-video
                          announce (inert until configured)
  videoList.js            Viewer-facing library (ordered, ready-only, signed thumbnails)
  order.js                Apply custom video order (new uploads float to top, newest first)
  theme.js                Palette presets, validation
  theme-client.js         Apply + cache palette in the browser
  audit.js                Append-only admin action log (capped)
  ratelimit.js            Sliding-window limiter (fails open)
  __tests__/              Vitest tests — pure logic plus resolveAccess, the
                          manifest route, and the first API route coverage
                          (helpers/route.js harness)
styles/globals.css        Design system (dark glassmorphism, gradient accents, Inter)
public/
  (manifest.webmanifest is generated by pages/api/manifest.js — see below;
   no static file lives here anymore)
  sw.js                   Service worker — caches only the static app icons
  icon-192.png            App icon (192×192)
  icon-512.png            App icon (512×512)
  icon-maskable-512.png   Maskable app icon (512×512, adaptive/Android)
  apple-touch-icon.png    iOS home-screen icon
instrumentation.js        Sentry server/edge init hook (opt-in)
instrumentation-client.js Sentry client init (opt-in)
sentry.server.config.js   Sentry Node.js runtime init (opt-in)
sentry.edge.config.js     Sentry Edge runtime init (opt-in)
next.config.js            Wrapped with withSentryConfig; rewrites
                           /manifest.webmanifest to /api/manifest
.github/workflows/ci.yml  Lint + test + build on push/PR to main
vercel.json               Vercel cron: the daily scheduled transcript collection
```

---

## Admin panel (`/admin`)

Tabbed layout, gated server-side to staff roles, with live count badges on
Viewers/Shares. Which tabs render depends on the caller's capabilities — a
manager sees Videos, Shares, Activity and Analytics only. That is a
convenience, not the authorization boundary: the routes behind each tab
enforce it independently.

- **Videos** — upload (drag-and-drop, progress, cancel/retry), rename, delete,
  drag-to-reorder, search, encoding-status badges, per-video collection
  assignment, a per-video **watermark override** (Default/Always/Never), a
  a per-video **Schedule** (publish-at / expires-at window, an optional weekly
  repeat such as "Sundays 09:00–13:00", and optional per-group windows that
  open the video earlier or keep it longer for one group — with Scheduled,
  Expired and "Weekly · on/off now" badges), a per-video **Chapters & notes** dialog (timestamped
  chapters typed one per line, plus free-text sermon notes — the server
  parses the chapters, sorts them on save, and reports back any line it could
  not read), **Transcribe** (bunny.net's Transcribe AI, priced on the button,
  with optional **suggested chapters** that are never saved until accepted),
  each video's 👍/👎 totals and a **Recount ratings** button, a per-row
  **Stats** toggle showing that video's share-link analytics inline,
  per-video private share-link creation (with an "email the link" option),
  and **multi-select bulk sharing** (select several videos, share them with
  several recipients in one request) as well as **bulk delete** and **bulk
  move to a collection**. Includes a Collections manager (create/delete).
  An admin-only **Public link** button makes one video watchable with no
  account at all, on its own separate page (see "Public links" below).
  A per-video **"Private list"** button opens a persistent, editable panel
  of everyone added to that one video's list — add several emails at once
  (only the ones not already on the list get a new share and a
  notification; existing list members are untouched), and remove someone to
  revoke their access immediately. A "Notify new people by email" checkbox
  (on by default) controls only the notification, not whether the share is
  created. The list is scoped strictly to shares it created itself — a link
  to the same video and person made from the regular Share/Bulk share
  button is separate, isn't shown on the list, and isn't touched by
  Remove.
- **Roles** _(needs `roles.manage`)_ — create roles from the capability
  catalog and see who holds each. **Remove any viewer's comment**
  (`comments.manage`) is the capability for moderating comments, which
  happens on each video's watch page. Every role that could manage viewers
  on 2026-10-11 was given it once (`lib/commentsGrant.js`), on the first
  staff visit to the admin page after that deploy; take it off a role and it
  stays off. Capabilities you don't hold yourself are
  greyed out with a reason: you can only hand out what you have.
- **Viewers** — a queue of pending **access requests** to approve or deny,
  plus add/remove approved emails, **bulk add** (paste a list), each
  viewer's **last-seen** time, per-viewer **tags** (group membership), and a
  per-viewer **role** select (Viewer/Manager/Admin). Addresses that are admins
  via `ADMIN_EMAILS` show a read-only "Admin (env)" chip instead, and you
  cannot change your own role.
- **Groups** — create groups, see member counts, and optionally **restrict** a
  group to an explicit list of videos so its members see only those. Tags
  already in use that have no group record are listed so they can be promoted
  to one. Deleting a group drops its restriction; members keep the tag as a
  plain label.
- **Shares** — every share link with recipient, expiry, **view count/last
  viewed**, **playback** (plays, furthest % watched, completed), **bundled**
  status, and **emailed** status; email/resend, extend expiry, and revoke —
  each single or **multi-select bulk**, with per-link success/failure
  results (email is bundle-consolidated when bundled). Creating a link
  (single or bulk) includes a **watermark** override.
- **Settings** — the **site name** (header, page titles, and share emails —
  applied to all visitors immediately, no redeploy), the **app icon** (upload
  one picture; the browser makes the three sizes, no redeploy), homepage video count, the
  site **color palette** (7 presets +
  custom, applied to all visitors), the **email watermark** global default
  and exemption list, a **geo-location whitelist** (two independent
  enable/disable toggles — `GEO_WHITELIST` and the `ADMIN_GEO_WHITELIST`
  bypass — plus a toggle-free `ADMIN_GEO_BYPASS_EMAILS` identity bypass —
  with all three lists shown read-only, since they're set via env vars, not
  the admin panel), and the email/push status panels.
- **Activity** — recent admin actions (viewer add/remove, role change, group
  save/delete, share
  create/bulk-create/extend/revoke/email/list-add/list-remove, video
  rename/delete/bulk-delete/reorder/collection change/watermark, watermark
  exemptions, settings, palette, collections), each with actor and time.
- **Analytics** — total views, 30-day views, watch time, video count, a 30-day
  views chart, a most-watched list, and a collapsible **per-video share
  analytics** panel rolling up existing share-link tracking.
- **Tools** — series, required viewing, live events, all comments, transcript corrections, drop-off, CSV exports and
  backup; each for those who hold its capability (see "Series, live events, the weekly email and staff tools").

---

## Email delivery of share links

When `RESEND_API_KEY` and `EMAIL_FROM` are set:

- Creating a share link (Videos tab → Share) emails the recipient automatically —
  a branded message with the video title, a watch button, the exact expiry, and a
  note that the link only works for their email address.
- The Shares tab shows an **Emailed** badge (with timestamp) per link and an
  **Email / Resend** button for links created before email was configured, failed
  sends, or lost emails.
- Email failures never lose the link: the admin sees the error, can copy the link
  manually, and can retry later. Sends are recorded in the activity log.
- A new **access request** also emails everyone holding the people-management
  capability (admins and `ADMIN_EMAILS`), with the requester's address and
  their note. It links to `/admin` and never carries an approve-by-link — a
  link that grants access from an inbox grants it to whoever else can read
  that inbox. Only a genuinely new request sends; re-asking while one is
  pending sends nothing. A failure here never fails the request itself.

The sending domain must be verified in Resend or delivery will fail (the error
surfaces in the admin UI).

---

## Public links

An admin can make **one video at a time** watchable by anyone with the address,
with no account and no sign-in, from the Videos tab (**Public link**). It is
the only part of the portal that serves video without a session, and it is
deliberately narrow:

- **Its own page** (`/watch/public/<id>`), not a relaxed branch of an existing
  one. That page shows one video, its chapters and its notes — no search, no
  collections, no counts, no link into the library, and a `noindex` so it does
  not turn up in search results.
- **Default deny, and fails closed.** A video is public only while a row exists
  for it. If Redis can't be read the link 404s rather than risk publishing —
  the opposite of how schedules behave, and on purpose: a link briefly down
  beats the library briefly public.
- **Still gated by the publish/expiry window**, and still played through a
  fresh signed, time-limited token. "Public" means no login; it never means an
  unsigned or permanent URL.
- **No per-viewer anything** — no watermark, no resume position, no last-seen,
  no push. Those are all keyed to an email address, and there isn't one.
- **Admins only.** Managers see a **Public** badge on the row but cannot change
  it; publishing needs `settings.manage`.

Anyone the address is forwarded to can watch. Turning it off is immediate.

---

## Podcast feed

Each viewer can get a private feed address from **My activity** and paste it
into any podcast app. Off until an admin enables it in **Settings → Podcast
feed**.

**The address identifies the account and grants nothing.** It carries a
256-bit random token, and approval, role, group restrictions and publish
windows are all re-resolved from Redis on every poll and every episode
download — through the same code the website uses. So removing a viewer,
restricting their group, or expiring a video takes effect on their next poll,
with no revocation step, because there was never a grant to revoke.
**Regenerate** replaces the address if it is ever shared by mistake.

### Setting it up

The feed serves media from the bunny.net CDN pull zone, so it needs
`BUNNY_CDN_HOSTNAME` set. Then, **on the bunny.net library itself**:

1. Enable **MP4 Fallback** under the library's Encoding settings.
2. Be aware that bunny.net generates an MP4 only for videos uploaded **after**
   that setting was turned on. Existing recordings have no MP4 and their
   episodes will fail to download until they are re-uploaded.

**Episodes are video until they have an audio file** (see "Setting up audio" below); then they are MP3, at an address
ending in `.mp3`. Without one: bunny.net Stream has no audio-only or MP3
rendition — this was checked against their documentation, not assumed. Episodes
are therefore MP4 video at the height set by `BUNNY_MP4_HEIGHT` (default 720).
They play in essentially every podcast app, but a 90-minute service is a much
larger download than audio would be. If audio matters more than convenience,
the honest answer today is to publish audio elsewhere rather than expect this
feed to produce it.

The feed marks itself `<itunes:block>Yes</itunes:block>` so it is never listed
in Apple's public directory, and every denial — unknown address, retired
address, or an account that lost access — returns an identical `404`.

---

## Series, live events, the weekly email and staff tools

[FEATURES.md](FEATURES.md) lists what these do. What needs setting up, or care:

- **Weekly email** — needs `RESEND_API_KEY` and `EMAIL_FROM`, the portal's address (`APP_BASE_URL`) and `CRON_SECRET` (16+ random characters). Until
  all are set, the checkbox is not offered. `/api/cron/daily` sends it on Friday and Saturday mornings (UTC,
  `vercel.json`); nobody gets two in a week, and the second run finishes what the first could not.
- **Required viewing and group-only events** go by groups (viewer tags). Asking a group to watch a video does not
  give it access; the report marks videos a member cannot see.
- **Live events** — paste the stream's address from YouTube, Vimeo, Cloudflare Stream or bunny.net. Make the stream
  unlisted, or limit it to this portal's address at the service: the portal cannot make it private.
- **Backup** (owners) — *Download a backup* saves one JSON file of everything in Redis except transcripts, rate limits,
  push subscriptions and podcast links. It holds email addresses and private notes, so store it accordingly. *Restore*
  replaces every item the file mentions and leaves the rest, which also brings back people removed and share links
  revoked since. Keep the page open until it says it has finished.

## Setting up audio, offline saving, backups and the AI

- **Handouts** — create a Storage zone at bunny.net and set the two `BUNNY_STORAGE_*` values. Links and discussion
  questions work without it.
- **Listening and saving for offline** — turn them on in `/admin` → Tools → Listening. Without audio files they use the
  smallest video file, so the library needs **MP4 Fallback**. Saving also needs the browser to be allowed to read the
  file: in the pull zone's *Headers* settings, turn on CORS headers and add `mp4` and `mp3` to the list of extensions.
- **Audio files** — bunny makes none, so `.github/workflows/audio.yml` converts the library on GitHub every night, 20
  videos at a time:
  1. Connect a pull zone to the storage zone, turn on **token authentication**, and set `BUNNY_AUDIO_HOSTNAME` and
     `BUNNY_AUDIO_TOKEN_KEY`.
  2. In this repository's *Settings → Secrets and variables → Actions*, add the **variable** `PORTAL_URL` (this portal's
     address) and the **secrets** `CRON_SECRET`, `BUNNY_STORAGE_ZONE` and `BUNNY_STORAGE_KEY` (and `BUNNY_STORAGE_HOST`
     if the portal has one), with the same values as the portal.
  3. Run *Audio* from the Actions tab, or wait for the night. It uses GitHub Actions minutes. If the video
     library only allows certain countries, GitHub's machines have to be in one of them.
- **Weekly backup** — made by the daily job on the first day, other than Friday and Saturday, when the last is a week old;
  the newest eight are kept. `/admin` → Tools → Backup lists them, makes one now, and downloads one **decrypted**, which is
  the file *Restore* takes. They sit in the same bunny account as the videos, so download one somewhere else now and then.
- **Ask the library and summary drafts** — each question makes two requests to Anthropic and costs money. What is sent is
  the question, then short transcript passages from videos that person may watch; for a draft, the title and the whole
  transcript. No name or address is sent. A request one model declines is passed to another by Anthropic
  (`fallbacks`). Limits are per person and per day (`AI_DAILY_LIMIT`), and set a spending limit in the Anthropic console too.
  `lib/features/ai.js` uses plain `fetch`, not Anthropic's SDK, under this repo's no-new-dependencies rule.
- **Daily job** — `/api/cron/daily` sends event reminders every morning, the weekly email on Friday and Saturday, and makes
  the backup on other days. It needs `CRON_SECRET`.

## Setting up recordings, translations and linked portals

- **Recordings of events** — set the Cloudflare or Vimeo values above, then tick *Put the recording in the library by itself* on an
  event. Once it is over and the service has a file, bunny.net fetches it (it does not pass
  through the portal), and it is linked to the event and sent to those who signed up. The portal looks when someone opens
  the events page, when staff press *Look now*, and in the daily job. Turn on recording in Cloudflare's live input too.
- **New videos and translations** — use `ANTHROPIC_API_KEY`, and count towards `AI_DAILY_LIMIT`. The transcript and title
  are sent to Anthropic. A translation is sent in pieces of 100 lines, each counting once. Both need a transcript first.
- **Linking portals** — make one secret (`openssl rand -hex 32`), and set `PEER_SECRET` and `PEER_PORTALS` in each portal.
  *All portals* then appears in Tools for owners. It works only where the same person is an owner (`ADMIN_EMAILS`), and each portal decides that for
  itself. Copying a video needs `BUNNY_CDN_HOSTNAME` and **MP4 Fallback** in the portal it comes from, and a different
  bunny library in the one it goes to. Each address must match that portal's own `APP_BASE_URL`.
- **Reading reminders and event messages** — sent by the daily job, by notification or email, so they need those set up.

## Setting up clips, voices, search by meaning and giving

- **Short clips and spoken translations** are made by a GitHub workflow (`.github/workflows/media.yml`, every four hours, or
  at once from the Actions tab), because the website's host stops work after a minute. They need file storage and its
  pull zone as for listening, and `CRON_SECRET`. In the repository's settings, under *Secrets and variables → Actions*, add
  the variable `PORTAL_URL` (this portal's address) and the secrets `CRON_SECRET`, `BUNNY_STORAGE_ZONE` and
  `BUNNY_STORAGE_KEY` (and `BUNNY_STORAGE_HOST` if yours has one); the audio workflow uses the same ones. Clips also need
  `BUNNY_CDN_HOSTNAME` and **MP4 Fallback** at bunny.net. Until `PORTAL_URL` is set the workflow does nothing, and with
  nothing waiting it stops in seconds.
- **The voice** is Google's. In Google Cloud, enable the *Cloud Text-to-Speech API*, make an API key limited to it, and add it as the
  GitHub secret `GOOGLE_TTS_KEY`. Google charges by the letter; Tools shows how many a translation has.
- **Search by meaning** — set `VOYAGE_API_KEY`, redeploy, then press *Prepare* in Tools. New transcripts follow in the daily job.
- **Giving** — start with a Stripe **test** key (`sk_test_…`). In Stripe, turn on the customer portal (*Settings → Billing →
  Customer portal*), which is where people change or stop a monthly gift, and receipts by email if you want them. A
  restricted key needs to write Customers, Checkout Sessions, Customer portal, Prices, Products and Subscriptions, and to read Charges. Set
  `STRIPE_SECRET_KEY`, redeploy, fill in Tools → Giving, and give once with Stripe's test card. Then swap in the live key.
  No webhook is needed: gifts are read from Stripe whenever someone looks.
- **Children** — an owner turns it on in Tools → Children, and staff mark the videos. It can be used a minute later.

## Security notes

- **Access is by email identity.** Admin, approved-viewer, and share-recipient
  checks all compare the session's normalized email. Keep Auth0 **sign-ups
  disabled** (or require verified email) so nobody can self-register as an
  approved/admin address.
- **`/admin` is gated server-side** via `getServerSideProps`, and every
  `/api/admin/*` route independently returns `403` for non-admins.
- **Playback is always tokenized** — signed, time-limited embed URLs generated
  per request; no permanent public URL is used or exposed.
- **Share-link mismatches don't reveal** the intended recipient's email.
- **Authorization is capability-based and re-checked per route** — every
  `/api/admin/*` route independently requires its own capability, so a UI that
  renders a tab it shouldn't can never turn into an actual privilege.
- **Group scoping is enforced on the server**, including on the watch page,
  which 404s an out-of-scope video before minting an embed token — a video
  omitted from a list is not the same as a video the viewer can't reach.
- **Role resolution fails closed** and `ADMIN_EMAILS` resolves without touching
  Redis, so an infra failure can neither grant privileges nor lock the
  bootstrap admin out.
- **Optional `email_verified` enforcement** (`REQUIRE_VERIFIED_EMAIL`) refuses
  unverified sessions before any approval or role lookup. A missing claim counts
  as unverified. Share and bundle pages are included — the check runs before the
  link is looked up, so it cannot be used to probe whether a link is live.
- **Access requests grant nothing.** The request endpoint takes the address from
  the session (never the body), is rate-limited to 5/day, and only queues a
  record for an admin to act on.
- **Scheduled videos are unreachable by URL** outside their window, not merely
  hidden from the list — the watch page 404s before minting an embed token.
- **Thumbnails** are CDN-token-signed (when a token key is present) so they keep
  working with "Block Direct URL File Access" enabled.
- **Rate limiting** guards the video list, upload, share-creation, and broadcast
  endpoints (fails open if the limiter backend is unavailable).
- **Idle sign-out** logs users out after 30 minutes of inactivity.
- Direct bunny.net CDN file URLs are never used by the app; to lock them down
  fully, enable **Block Direct URL File Access** on the library's Security tab.
- **Email watermark** is a re-sharing deterrent, not DRM — it overlays the
  viewer's email on playback but does not prevent screen recording. Layered
  resolution (exemption → per-share → per-video → global default) is in
  `lib/watermark.js`.

---

## Common issues

- **Homepage shows a title list instead of thumbnails** — `BUNNY_CDN_HOSTNAME`
  isn't set (or the deploy hasn't picked it up). The grid appears once the API
  returns thumbnail URLs.
- **Thumbnails 403 directly but load in the app** — expected: that's
  referrer-based hotlink protection. Direct/off-site access is blocked.
- **An installed app doesn't show the new name right after a rename** — not a
  bug. `/manifest.webmanifest` and the `apple-mobile-web-app-title` meta tag
  are both generated live from the admin-set name (`pages/api/manifest.js`,
  `pages/_document.js`), so a fresh install always gets the current name. An
  *already-installed* app only picks it up on whatever schedule the OS/browser
  re-checks an installed PWA's manifest — that varies by platform and isn't
  something the app controls, and can take a few app opens or several days.
  The app icons themselves are static image files and always need a file
  edit + redeploy to change, regardless of the name.
- **Share emails aren't sending** — confirm `RESEND_API_KEY` and `EMAIL_FROM` are
  set and picked up, and that the `EMAIL_FROM` domain is verified in Resend. The
  exact error appears in the admin UI when a send fails.
- **Login loops or "callback URL mismatch"** — the Auth0 app's Allowed Callback
  URLs must contain `https://your-domain/auth/callback` (v4 path), and
  `APP_BASE_URL` must match the exact production URL with no trailing slash.
- **Resume doesn't work** — the Bunny embed must expose the player.js protocol;
  playback still works either way. Check the console/network for `/api/progress`.
- **`npm install` fails on deploy** — usually a stray `package-lock.json` /
  `yarn.lock` committed alongside `package.json` (gitignored here on purpose), or
  a peer-dependency mismatch after a manual version bump.
- **Upload fails with HTTP 401** — a stray newline/space in `BUNNY_API_KEY` /
  `BUNNY_LIBRARY_ID` corrupts the TUS signature (the app trims them; re-paste
  cleanly in Vercel if it recurs).
- **"Redis client was initialized without url or token" / every admin tab fails**
  — with more than one storage database connected, Vercel prefixes the injected
  variable names with the store's name (e.g. `fablevideo_KV_REST_API_URL`). The
  app resolves any variable ending in the expected name, so redeploy after
  connecting the store; check Settings → Environment Variables to confirm.
- **Query Monitor panel doesn't show up** — `QUERY_MONITOR_ENABLED` only takes
  effect after a redeploy (it's a server-side env var), and the panel only
  renders for a *signed-in* user, on a page whose props include `user` — check
  `/api/monitor` directly: `404` means the flag isn't on for that deployment,
  `401` means you're not logged in.

---

## Scaling notes (Redis/Upstash)

A homepage visit costs a small, fixed number of Redis commands (viewer check,
homepage count, video order, last-seen, plus collections/progress reads). At
~1,000 visits/day this stays well under typical free-tier limits. Watch history
and the audit log add bounded writes. If traffic grows into the 10,000+
daily-visit range, move the rarely-changing settings (viewer list, count, order,
palette) to Vercel Edge Config to cut Redis load, leaving Redis for the TTL-based
share links and per-viewer progress.

---

## Continuous integration

Every push / PR to `main` runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml):
**install → lint → test → build**, on Node 22. It mirrors the Vercel deploy
(fresh install, no lockfile), so a broken build fails the check before it ships.
Because there's no lockfile, a green local run and a red CI run usually mean a
freshly published dependency version. Consider enabling branch protection to
require the check on PRs.

---

## License

Private project — access by invitation only.
