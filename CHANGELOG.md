# Changelog

All notable changes to Marine Video Portal are documented here. Format loosely
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

Newest first. Each block is one merged pull request; the entries below the
last block are the earlier part of this unreleased cycle.

### 2027-01-02 — Publishing, prayer, serving, families, clips, voices and giving

#### Added

- **Ten more features, built the same way in all three portals**: new videos can start hidden until someone publishes
  them, to everyone or to chosen groups; a prayer wall; sermon notes with words to fill in; a rota for events, with swaps and
  reminders; a follow-up list for staff and group leaders; search by meaning; spoken translations; short captioned clips
  for social media; children's profiles; and giving through Stripe.
- **All are off, or show nothing, until set up**: see "Setting up clips, voices, search by meaning and giving" in the README.
- **Events limited to some groups can now be recorded automatically**: the recording is shown to those groups only.
- **The sign-in client is wrapped** (`lib/auth0.js`, `lib/features/kidMode.js`): in a browser handed to a child, nobody is signed in as
  far as the rest of the portal can tell.

### 2027-01-02 — Playlists, reading plans, event sign-up, translations, recordings and linked portals

#### Added

- **Ten more features, built the same way in all three portals**: playlists and favorites, shared with a group; *Picked
  for you*; Bible reading plans with a morning reminder; translated transcripts and captions; watching together in step;
  event sign-up with a waiting list and check-in; questions and polls at events; one draft of everything a new video
  needs; recordings of events fetched into the library; and, for owners of several portals, one place to copy videos and
  manage viewers across them.
- **Recordings, AI drafts and linked portals are off until set up**: see "Setting up recordings, translations and linked
  portals" in the README.
- **Viewer removal is one function** (`lib/viewerRemoval.js`), used by the Viewers tab and by linked portals.

### 2027-01-02 — Courses, groups, handouts, listening, languages, AI answers and backups

#### Added
- **Ten features, built the same way in all three portals** (`lib/features`, `components/features`): handouts beside the
  player; speakers and topics; courses with quizzes and certificates; group pages with a leader's note and discussion;
  live chat, reminders, calendar entries and recordings; weekly encrypted backups; Ask the library and summary drafts
  (Claude, answering only from transcripts the asker may watch); listening with the screen off, saving for offline and
  MP3 podcast episodes; a big-screen page; and the viewer's side in Spanish, French, Portuguese and Simplified Chinese.
- **Everything is off or hidden until it is set up or used**, except languages, which follow the viewer's browser. New
  settings are in the README under "File storage, backups, audio, AI and Android".
- **Fixed: the service worker was not always registered.** It waited for the page's `load` event even when that had
  already happened, so on a fast load the portal was not installable and notifications could not be turned on.
- **The daily job is now `/api/cron/daily`** in place of `/api/cron/digest`; `vercel.json` schedules it, nothing to do.
- **Tests**: every new route runs in `features.redis.test.js` against a real redis-server; `languages.test.js` checks that
  each language covers every phrase.

### 2027-01-01 — Series, notes, live events, weekly email and staff tools

#### Added
- **Thirteen features, built the same way in all three portals** (`lib/features`, `components/features`; what differs
  is in `lib/portal.js`): search results that open at the moment something is said; series with "Up next"; replies,
  reports and a staff list for comments; private timestamped notes; a weekly email; Bible passages from transcripts;
  clip links; transcript correction; a drop-off chart; CSV exports; backup and restore; required viewing with a report;
  and live events. Staff find theirs in the new **Tools** tab.
- **Nothing changes until it is used**: with no series, event or required viewing set up, the homepage is as it was.
  The weekly email is offered only with email and `CRON_SECRET` set up.
- **Tests**: `features.test.js` covers the rules; `features.redis.test.js` runs every new route through the real access
  rules, the real Upstash client and a real redis-server.

### 2027-01-01 — Caption sanitizer in one pass

#### Changed
- **`lib/captions.js` strips cue markup and stray brackets in a single
  replace.** The old two-step strip (tags, then every remaining `<`/`>`) was
  already complete, but CodeQL's incomplete-multi-character-sanitization rule
  reads one replace at a time. One pass with `TAG_OR_BRACKET` gives identical
  output (checked against the old version on 200,000 random bracket-heavy
  strings; the existing `<script` tests are unchanged and pass).

### 2027-01-01 — Sentry's bundler plugin gets a patched glob

#### Security
- **`overrides` gives `@sentry/bundler-plugins` glob ^15.0.21**, which brings
  minimatch 11.0.33, clearing the last moderate `glob`/`minimatch` advisories.
  The plugin requires glob ^13 (Sentry 11 still ^14), and no 13.x or 14.x
  release is patched. It uses glob in one place (`globFiles`:
  `glob(patterns, { absolute, nodir, root })`, collecting build output for
  source-map upload); glob 15 keeps that call, and returns the same files as
  glob 13 for Sentry's own patterns. `npm audit` reports 0 vulnerabilities.
  **Remove the override** once Sentry's own range reaches a patched glob.

### 2026-11-11 — Next.js 16.4.6 and Sentry 10.78.0 for new critical advisories

#### Security
- **Minimum versions raised past two new critical advisories**: `next` to
  ^16.4.6 (unauthenticated remote code execution in image optimization with
  SVGs, GHSA-2464-fhr4-w9xw, and in `use cache` functions,
  GHSA-673q-mjm6-r5xr; plus a Server Actions denial of service,
  GHSA-p3m5-59mp-jv5r) and `@sentry/nextjs` to ^10.78.0 (middleware bypass
  through the tunnel route, GHSA-mchm-gjx6-7h55). With no committed lockfile a
  fresh install already resolved past them, but the production build from
  2026-10-12 predates both fixes; raising the floors makes sure the next
  build, and every one after, is past them. Two moderate advisories remain in
  `glob`/`minimatch`, reached only through Sentry's build-time source-map
  plugin.

### 2026-10-11 — Viewer managers can remove comments

#### Changed
- **Every role that can manage viewers can now remove any viewer's comment.**
  It is granted once, the first time someone with staff access opens the
  admin page or the Roles tab after this deploy, and the Activity log says
  which roles got it. Taking it off a role afterwards sticks. The old built-in
  Admin role, for anyone not yet converted, includes it too.

### 2026-10-11 — Removing a viewer deletes their data

#### Changed
- **Removing a viewer deletes what was recorded about them**: their watch
  history, saved list, votes and comments on every video. Their votes are taken
  back out of the totals in the same Redis script that deletes them. The data
  goes before their access, so if anything fails they stay on the list and the
  removal can be tried again; the confirmation says so before you click. An
  `ADMIN_EMAILS` owner's data is kept, since the list doesn't decide their
  access. The activity log records how many votes and comments went.

### 2026-09-25 — Staff limited to certain groups

#### Added
- **Group limits for staff.** A person's roles can now be limited to certain
  restricted groups (Viewers tab → roles dialog → "Limit to certain groups").
  Their capabilities then reach only those groups, their members, and the
  videos those groups can watch; in the library they see what their groups
  see. They upload into their groups, delete only videos no other group can
  see, add new viewers straight into one of their groups, and change who is in
  their groups. Settings, roles, the activity log and broadcasts are never
  available with a limit, and neither are the library-wide controls
  (collections, the homepage order, a group's own record). Owners can't be
  limited, and a limit whose groups are all deleted means no groups — never
  the whole portal.

#### Fixed
- **Transcription logged the wrong actor and shared one limit.** The
  transcribe route passed the caller's whole access record where it meant
  their email, so the activity log stored an object as the actor and every
  admin shared a single 10-an-hour transcription limit.

### 2026-09-24 — Bounded watch progress; delete forgets the watermark setting

#### Fixed
- **Watch progress had no bounds.** `POST /api/progress` took any string up
  to 100 characters as a video id with no rate limit, so a signed-in viewer
  could grow their own progress record without end. It now takes only a
  video-id-shaped value the viewer's groups allow, is rate-limited (300 per
  10 minutes — the player saves every few seconds), and each viewer's record
  holds at most 1,000 videos: a new video at the cap drops the least recently
  watched. Normal saves are still one Redis command.
- **Deleting a video left its watermark setting behind.** Both the single and
  the bulk delete now clear it with the rest of the video's data.

### 2026-09-24 — Library read to 1,000 videos; request-access page fix

#### Fixed
- **The request-access page crashed.** A signed-in person who was not yet
  approved, and had not asked for access, got an error page instead of the
  form: #38 placed the search "more matches" notice inside that form, where
  the variable it reads does not exist. The notice now sits under the
  homepage search, where it was meant to be. Lint now checks page and
  component code for undefined names too (it covered only server code), so
  the same mistake fails lint.
- **The library was read to 500 videos, silently.** It is now read to 1,000,
  and past that the admin Videos tab, Analytics and search say so. Analytics
  reports the library's real video count. A video uploaded between two page
  reads can no longer appear twice.

### 2026-09-24 — Search, scheduling, transcripts, comments (#38)

**Deploy note:** set `CRON_SECRET` (16+ random characters) in Vercel to switch
on the scheduled transcript collector. Without it, `/api/cron/transcripts`
answers 404 and transcripts are still collected when an admin opens the Videos
tab. The schedule in the new `vercel.json` is daily, because Vercel's Hobby
plan refuses to deploy anything more frequent; on Pro it can be `*/15 * * * *`.
No data migration.

#### Added

- **Comments under videos.** Anyone who can watch a video can read and add
  comments; a comment appears at once. Other viewers see the author's account
  name, never their email. An author can delete their own; the new **Remove any
  viewer's comment** capability (`comments.manage`) can remove anyone's, and
  that removal is audited. Gated like watching (group scope, publish window),
  rate limited 30 an hour per person, capped at 500 per video, removed with the
  video, and shown as plain text.
- **Per-group publish windows.** A group can get its own window beside the
  video's — early access for leaders, or longer access for a class. They only
  ever add time; hiding a video from a group is what group restrictions are for.
- **Repeating weekly windows** ("Sundays 09:00–13:00"), read in the time zone
  the rule was saved in, and past midnight when the end is before the start.
  They narrow the default window only, so group windows are not limited by them.
- **Search by passage** — "Philippians 2" finds "Phil 1:27–2:11" in titles and
  notes, in any spelling — and **Browse by book** on the homepage.
- **Search by word form** — "baptism" finds "baptised" and "baptizing".
- **Search in every transcript language.** Translations are matched inside
  Redis and come back as ids only, so a library of many-language sermons does
  not make every search load every translation.
- **Search reaches the whole library**, not only the page the homepage holds.
- **Scheduled transcript collection** (`/api/cron/transcripts`), so a finished
  transcription no longer waits for an admin to open the Videos tab. A queued
  job now waits three days, not one, before being given up.
- **Link to a moment in a video** (`?t=`).
- **Group access by collection**, and choosing groups while uploading.
- **Podcast episode artwork** through an entitlement-checked route.
- **Admin-set app icon**, also used on push notifications.
- **Ratings recount**, and a vote and its totals written in one Redis step.

#### Fixed

- Rating and saving to My List now check the publish window, as watching does.
  Before, anyone who knew a video's id could rate it before it was published.
- Deleting a video left its translated transcripts and language index behind.
- The schedule editor's group-window rows wrapped their remove button onto a
  line of its own.

### 2026-09-19 — Transcripts, My List, AI chapter suggestions, ratings, group membership (#37)

#### Added

- **Transcripts** from bunny.net's Transcribe AI, shown under the player with
  clickable timestamps. The route returns the text, never the caption URL, so
  a transcript is gated exactly like the video.
- **My List** — a per-viewer saved queue.
- **AI chapter suggestions** that propose but never write: an admin accepts
  them into the chapter editor.
- **Rating a video** (👍 / 👎). A viewer sees only their own vote; totals go to
  staff.
- **Bulk group membership**, requiring `viewers.read` as well as
  `groups.manage`, because who is in a group is people data.

#### Fixed

- The caption sanitizer let an unterminated tag survive a single strip pass.

### 2026-09-19 — Request parameters and an open redirect (#36)

#### Security

- **Push broadcast click targets could leave the site.** The check was
  `startsWith("/")`, which `//evil.com` and `/\evil.com` both pass; the service
  worker would then navigate an open portal tab there. It now requires a single
  leading slash, checked through `new URL()`.
- **Every request parameter goes through `lib/params.js`**, which rejects a
  wrong-typed value instead of coercing it. Twenty older call sites still used
  `String()` / `Number()`, which turn `["abc"]` into `"abc"` and `true` into
  `"true"`.

### 2026-09-17 — Pre-paint palette hardening (#34, #35)

#### Security

- The pre-paint theme script now checks that the cached palette colours are
  6-digit hex before applying them, instead of trusting localStorage.
- CodeQL #7: the theme storage key is escaped with `jsLiteral()` before it is
  embedded in the inline boot script. `JSON.stringify` alone leaves `</script>`
  and U+2028/U+2029 able to break out. Nothing was exploitable (the key is a
  constant); the call site is fixed rather than the alert dismissed.

---

### Security

- **The share and bundle watch pages now honour `REQUIRE_VERIFIED_EMAIL`.**
  Every other page gate called `blockedByEmailVerification`; `pages/watch/[shareId].js`
  and `pages/watch/bundle/[bundleId].js` did not, so with the toggle on an
  unverified session claiming a recipient's address could still play the video.
  The companion `/api/share-track` route already enforced it, so the page was
  laxer than its own tracking endpoint, and README/FEATURES already claimed the
  check applied "everywhere". The check runs *before* the link lookup, so it
  cannot be used to probe whether a link is live, and it renders the shared
  gate card rather than redirecting — an already-signed-in user would loop
  through `/auth/login` forever. `ADMIN_EMAILS` stays exempt, so the route back
  into `/admin` to switch the toggle off is never blocked.
- **Role assignment no longer widens who can watch.** `lib/roles.js`
  `resolveAccess()` derives viewer approval from holding any capability, so
  assigning a role also handed the target the private library — the outcome
  `viewers.manage` gates. The subset rule could not catch it, because the actor
  really does hold the capability being passed on. `assignmentNeedsViewerManage()`
  now additionally requires `viewers.manage` to give a first role to someone who
  cannot already see the library. Owners, role removal, and re-assignment to an
  already-approved person are unaffected. 6 new tests.
- **Baseline security headers** (`next.config.js`): `X-Frame-Options: DENY` and
  CSP `frame-ancestors 'none'` — `/admin` has one-click destructive actions and
  was framable by any origin — plus `nosniff`, `Referrer-Policy` and a
  `Permissions-Policy`. Not a full script CSP: the pre-paint theme script and
  Next's bootstrap are inline and would need nonces. `Referrer-Policy` is
  `strict-origin-when-cross-origin`, not `no-referrer`, because bunny.net
  thumbnail hotlink protection reads the Referer. No HSTS — Vercel sets it, and
  a wrong one is cached by browsers.
- **`isValidEmail` is linear-time** (`lib/auth.js`). It was
  `/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/`, whose two `[^\s@]` runs both match dots,
  leaving the split around the literal dot ambiguous — the polynomial-backtracking
  shape CodeQL flags, reached from `parseEmailList()` over pasted bulk address
  lists. The replacement is a `indexOf`/`slice` parser proven to accept exactly
  the same set over 500k generated inputs; note that neither `lastIndexOf` nor a
  plain `indexOf` reproduces the regex (it accepted `a@b.b.c` and `b@..bb.`),
  and both traps are now pinned by tests. Honest caveat: the old pattern was
  measured and did **not** show super-linear time on V8 at 32k characters, so
  this is a defensive rewrite matching the sibling repo and satisfying static
  analysis, not a fix for a demonstrated DoS.
- **`no-undef` is now an error for `lib/**` and `pages/api/**`**
  (`eslint.config.mjs`). `eslint-config-next` leaves it off for plain JS, so a
  call to an unimported function lints clean and only fails at runtime — the
  sibling repo shipped exactly that in an API route. It caught a missing
  `resolveAccess` import in this very change.

### Changed — roles are now admin-defined

The three fixed roles (Viewer / Manager / Admin) are replaced by **custom
roles**, matching the model in the sibling `fable-video2` repository. An owner
now builds roles out of a catalog of **13 granular capabilities** and assigns
any number of them to a person, whose permission is the union.

- **Finer capabilities.** `videos.read` / `videos.manage` / `videos.upload`,
  `viewers.read` / `viewers.manage`, `shares.read` / `shares.manage`,
  `analytics.read`, `audit.read`, `broadcast.send`, `settings.manage`,
  `groups.manage`, `roles.manage`. Routes that only list now need only the
  read half, so "can see the share list but cannot revoke" is expressible for
  the first time.
- **No self-escalation.** An actor may only create, edit, delete or assign a
  role whose capabilities are a subset of their own (`canDelegate`). Both
  directions are checked: granting upward, and *stripping* a role you could
  not have granted — "demote the person above me" is escalation too. This is
  what makes delegating `roles.manage` safe, and it had no equivalent under
  fixed roles because there was nothing to delegate.
- **The catalog is closed.** Capabilities are defined in code, never in Redis.
  A hand-edited record claiming `god.mode` is dropped on read and on write, so
  an admin-writable permission store cannot widen what the code enforces.
- **`ADMIN_EMAILS` is unchanged, and now stronger.** Owners hold the whole
  catalog, resolved without touching Redis. Demoting one is no longer merely
  *guarded against* — it is structurally impossible, because an owner's
  capabilities never come from stored data at all.
- **New Roles tab**, and the Viewers tab's role dropdown becomes a
  multi-role picker. Capabilities the actor does not hold are greyed out with
  a reason rather than hidden, so a delegated role manager can see the whole
  catalog and understand why a box is disabled.

**Migration — nobody loses access.** Both models use `k("roles")`, with
incompatible contents (`email → "admin"` before, `roleId → record` after).
Deploying without handling that would silently demote every Redis-promoted
admin, with no error anywhere. So there are two halves, both shipped:
`resolveCapabilities` falls back to reading an un-migrated fixed-role row, so
nobody is locked out however long the window lasts; and an idempotent
migration — run automatically when the Roles tab loads — materializes
**Manager** and **Admin** as real, editable roles, assigns them to whoever
held them, and clears the legacy rows. The mapping is deliberately generous:
anything someone could do yesterday they can still do today. The conversion
writes roles and assignments *before* deleting anything, so a crash mid-way
leaves someone holding both rather than neither.


Role-based access control and content-scoped viewer groups — the first change
to the portal's identity model since it shipped — plus the first features
aimed squarely at long-form recordings: chapters, sermon notes, and a
notification when someone asks for access.

### Added

- **Chapters per video** — a timestamped list ("Worship 0:00 · Announcements
  18:30 · Sermon 24:15 · Communion 1:11:00") rendered under the player, where
  clicking a chapter seeks to it. A 60–90 minute service recording is the case
  this exists for. Admins type one chapter per line in a dialog on the Videos
  tab, in `M:SS`, `MM:SS` or `H:MM:SS`; the **server** parses it, sorts by
  timestamp on save so the typed order doesn't matter, and **reports which
  lines it could not read** and which timestamps fall past the end of the
  recording rather than dropping them quietly. If `player.js` never becomes
  available the list still renders, as plain non-clickable text rather than
  buttons that would do nothing. Additive: a video with no chapters renders
  exactly as it did before.
- **Sermon notes per video** — free text under the player (an outline, the
  passage covered, who spoke), rendered as plain text with line breaks
  preserved and never as markup. The library's existing instant search now
  matches notes as well as titles, so a passage that was never in the title is
  findable months later. Search still only narrows the list the server already
  decided a viewer may see, so notes can't surface a video group scoping or a
  schedule had excluded. Scripture-reference *parsing* is deliberately not
  included — abbreviations, ranges and translations make it far deeper than it
  looks, and it isn't needed for the core value.
- **Public video links** — an admin can make one video watchable by anyone
  with the address, no account and no sign-in. It lives on its own route
  (`/watch/public/<id>`) rather than as an "or public" branch in the existing
  gates, so there is exactly one file to audit when asking what an anonymous
  visitor can reach. Default deny, and the flag **fails CLOSED on a Redis
  error** — the opposite of the schedule's polarity, and deliberate: a public
  link briefly 404ing during an outage beats publishing the library during
  one. A public video is still bound by its publish/expiry window, still plays
  through a fresh signed time-limited embed token, and carries no watermark,
  no resume position, no last-seen stamp and no push subscription — all of
  those are keyed by an email, and there isn't one. The page asks search
  engines not to index it, shows no search, no collections, no counts and no
  route into the library. Enabling it needs `settings.manage`, so a manager
  can see that a video is public but cannot make one public.
- **Per-subscriber podcast feed** — each viewer gets a private feed address
  (`/api/feed/<token>`) to paste into a podcast app, with a 256-bit token.
  The token is an **identity claim only**: approval, role, group video scope
  and publish windows are all re-resolved from Redis on every feed poll and
  every episode download, through the same `fetchVideoLibrary` the website
  uses. Removing a viewer, restricting their group or expiring a video takes
  effect on their next poll with no revocation step, because there is no
  grant to revoke. Regenerating replaces the address for a token that leaked.
  Off by default — unlike a schedule or a group, this widens how the library
  can be reached, so it is opt-in. Every denial answers an identical 404.
- **Access-request notifications** — a new request now emails and
  push-notifies the people who can action it, instead of waiting to be noticed
  on the Viewers tab. Recipients are derived from who holds the
  people-management capability (today: admins and `ADMIN_EMAILS`) rather than
  hardcoded, so moving that capability moves the recipients with it. Only a
  genuinely new request notifies — re-asking while one is pending sends
  nothing, so a refresh loop can't become a notification flood. Best-effort
  throughout: a mail or push failure never fails the request it describes, and
  with no Resend key and no VAPID keys nothing sends and nothing errors. The
  push says only who asked; the requester's note goes in the email, HTML-
  escaped, not onto a lock screen. There is no approve-by-link, deliberately.

- **User roles** — three roles, each a strict superset of the one below:
  **Viewer** (watch only), **Manager** (the video library, sharing, analytics
  and the activity log), and **Admin** (everything, including people and
  settings). Roles live in Redis and are assigned from the Viewers tab with no
  redeploy. Authorization is capability-based (`videos.manage`,
  `shares.manage`, `people.manage`, `settings.manage`, `insights.view`): every
  `/api/admin/*` route declares the capability it needs and re-checks it
  independently, so which tabs the panel renders is a convenience, never the
  boundary.
- **Group content restrictions** — the viewer tags introduced in v1.14.0 are
  now first-class groups (new **Groups** tab) that can optionally be
  restricted to an explicit list of videos. Members of a restricted group see
  only those videos in the library, search, collection chips,
  continue-watching, and on the watch page, which returns 404 for an
  out-of-scope video before any embed token is minted. Membership is still the
  tag itself, so no migration is needed and every existing tag keeps behaving
  as a plain label until a restriction is attached to it.

- **Editable site name** — the portal's name is now set from **Settings →
  Site name** and stored in Redis, so renaming applies to every visitor
  immediately instead of needing an env-var change and a redeploy. It reaches
  the header, every page title, and share emails. `SITE_NAME` and
  `NEXT_PUBLIC_SITE_NAME` are unchanged in meaning but are now only the
  starting value: the admin-set name wins over both, and both win over the
  built-in default. The name resolves server-side and ships in the first HTML
  rather than being fetched on mount like the palette — a late colour is a
  flicker, but a late brand name would have every visitor read the wrong one
  on first paint. The PWA manifest and iOS home-screen title did not follow
  this at first; that gap is closed below.
- **The PWA manifest and iOS home-screen title now follow the site name too**
  — `/manifest.webmanifest` was a static file, so an installed app's name was
  frozen at build time even after the editable site name shipped. It's now
  generated per-request by `pages/api/manifest.js` (rewritten from the same
  URL in `next.config.js`, so nothing that references `/manifest.webmanifest`
  had to change) and resolves the live site name, falling back to the default
  if Redis is unreachable — a cosmetic value must never break PWA
  installability. iOS Safari's "Add to Home Screen" reads a separate
  `apple-mobile-web-app-title` meta tag rather than the manifest, so
  `pages/_document.js` now resolves that live too. A fresh install always
  gets the current name; an already-installed app follows whatever schedule
  the OS/browser uses to re-check an installed PWA's manifest, which is a
  platform behavior this app doesn't control. The app icon *images* are
  unaffected — still static files, still need a file edit and a redeploy.
- **Self-serve access requests** — a signed-in but unapproved visitor can ask
  for access with an optional note instead of hitting a dead end. Requests
  queue at the top of the admin Viewers tab for approve / deny / dismiss. The
  request grants nothing: the address is taken from the session rather than
  the body (so nobody can queue someone else's address), it's rate-limited to
  5 a day, and approving is what adds the viewer.
- **Optional `email_verified` enforcement** — set `REQUIRE_VERIFIED_EMAIL` to
  refuse sessions whose Auth0 email claim isn't verified, before any approval
  or role lookup runs. Off by default (existing viewers predate the check, and
  not every Auth0 connection populates the claim), a **missing** claim counts
  as unverified, and `ADMIN_EMAILS` addresses are exempt so the flag can
  always be undone by whoever set it.
- **Scheduled publish / expiry per video** — an optional publish-at and/or
  expires-at window per video. Outside it, viewers lose the video from the
  library, search, continue-watching and collection chips, and its watch page
  404s before an embed token is minted. Staff always see it, badged Scheduled
  or Expired. No schedule means no constraint, as before.
- **First API route test coverage** — `lib/__tests__/helpers/route.js` drives a
  real handler through a fake req/res with Auth0 and Redis stubbed, and
  `routes.test.js` asserts the authorization boundary: anonymous 401s,
  under-privileged 403s, the verified-email gate, the role-assignment
  guardrails, and the access-request rules. Previously lint and build were the
  only automated checks on any `/api/**` handler.

### Known limitation

- **Podcast episodes are video, not audio.** Verified against bunny.net's own
  documentation rather than assumed: bunny.net Stream has **no audio-only or
  MP3 rendition** — a video's stored files are `playlist.m3u8`, optional
  `play_{height}p.mp4` fallbacks, the original, and thumbnails/captions.
  Episodes are therefore 720p MP4s (configurable via `BUNNY_MP4_HEIGHT`).
  They play in essentially every podcast app but are a far larger download
  than audio would be, which matters for a 90-minute recording on mobile
  data. Two further conditions live on the bunny.net library and cannot be
  set from this repo: **MP4 Fallback** must be enabled under its Encoding
  settings, and bunny.net only generates an MP4 for videos uploaded **after**
  that was turned on — existing recordings need re-uploading or their
  episodes will fail to download. The admin Settings panel states all of this
  next to the toggle rather than letting it be discovered by a subscriber.

### Changed

- `ADMIN_EMAILS` is now a **bootstrap seed** rather than the only source of
  admin. Its addresses remain admins unconditionally, resolve without any
  Redis call, and cannot be demoted from the UI — deliberately, so a bad or
  lost Redis write can never lock every admin out of a live portal. This
  closes the "admins are env-var-only" gap noted in the architecture contract,
  without giving up the recovery path.
- Removing someone from the viewer list now also clears any role they held. A
  role grants access on its own, so leaving it behind would have silently kept
  a removed person in.
- `lib/auth.js`'s `isAdmin()` is now `isEnvAdmin()`, and is explicitly the
  ENV-only check. Effective role resolution moved to `lib/roles.js`
  (`resolveRole` / `resolveAccess`), which fails closed on any Redis error —
  an infra failure grants neither access nor privileges, and a viewer whose
  group scope can't be resolved sees nothing rather than everything.
- Deleting a video now also prunes it from every group's allowlist, so a
  recycled id can't inherit an old grant.
- Push broadcasts now resolve staff roles as well as `ADMIN_EMAILS`, so a
  Redis-promoted manager or admin who isn't on the viewer list still receives
  them — and a demoted one stops.
- Deleting a video now also clears its schedule, alongside pruning it from the
  saved order and from every group's allowlist.
- Every page title now goes through one `pageTitle()` helper instead of a
  hardcoded "— Marine Video Portal" suffix repeated across twelve call sites,
  so a rename can't leave a stale suffix on a page nobody remembered.

### Fixed

- The Groups tab's video picker read `video.guid`, but `/api/admin/videos`
  returns `id` — so no checkbox ever matched and an allowlist couldn't be
  edited. Introduced and fixed within this unreleased set of changes.
- **Type confusion on an admin request parameter** (CodeQL, Critical). The
  chapters editor sent the video's duration in a field named `length`, and the
  route read `req.body?.length`. When a request body is an array or a string
  rather than an object, `.length` is the built-in size property — so a
  tampered body produced a number no caller sent. Introduced and fixed within
  this unreleased set of changes. Fixed at the root: the field is renamed to
  `durationSeconds` (no built-in to collide with), and every request parameter
  in the new routes now goes through `lib/params.js`, which **rejects** a
  wrong-typed value instead of coercing it — `String(["a","b"])` quietly
  becoming `"a,b"` is the same class of bug, and Next.js hands back `string[]`
  for any repeated query key.
- `/api/admin/notify` checked `req.method` **before** its capability guard, so
  an unauthorised caller got `405 Method not allowed` — which confirms the
  route exists and names the verb it wants — instead of a `403`. Every other
  admin route in the repo guards first; this one now does too, with a test
  asserting an unauthorised GET returns 403 and an authorised one still gets
  the 405 it deserves.

## [1.16.0] - 2026-07-30

An opt-in performance panel for diagnosing slow requests, off by default in
every environment until explicitly enabled.

### Added
- **Query Monitor performance panel** — a floating widget for signed-in users
  showing Redis query count/time, outbound bunny.net/Resend/web-push call
  count/time, SSR cost, client render time, and process memory/uptime, with a
  per-request breakdown. Gated entirely behind the new `QUERY_MONITOR_ENABLED`
  server-side env var; leave it unset to keep the panel fully inert (no
  instrumentation overhead, `/api/monitor` 404s).

## [1.15.0] - 2026-07-29

The per-video Share button now matches the bulk-share flow's recipient input
instead of taking only one email at a time.

### Changed
- **Multi-recipient single-video sharing** — the per-video "Share" button
  accepts comma/space/newline-separated emails or a tagged viewer group, the
  same recipient UI as bulk share, and posts through the bulk-share endpoint
  (scoped to that one video) so tagged groups and multiple ad-hoc emails work
  from either share entry point.

## [1.14.0] - 2026-07-26

Viewer tagging for faster recipient selection, one-click per-collection
sharing, and clearer share-row provenance in the admin Shares tab.

### Added
- Viewer groups/tags — tag approved viewers from the Viewers tab, filter the
  viewer list by tag, and pull a tagged group's emails into the bulk-share
  or Private list recipient box instead of pasting addresses one at a time.
- Per-collection sharing — a "Share collection" button on each collection
  selects every video in it and opens the existing bulk-share dialog,
  reusing the same machinery as a manual multi-select.
- Shares tab rows now show their created timestamp inline, plus "part of a
  bundle" and/or "via Private list" when applicable — so an admin can tell
  how a link came to exist without opening the bundle or Private list panel.

## [1.13.0] - 2026-07-25

Per-video "Private list" invites, one-click cleanup of the stale share/bundle
backlog, an email-based geo-whitelist bypass, and a share-storage rewrite that
cuts Redis command costs by 1-2 orders of magnitude — a new persistent way to
manage exactly who can see one video, plus operational housekeeping and a cost
fix landed alongside it.

### Added

- **Per-video "Private list"** — a persistent, editable panel (Videos tab →
  "Private list") showing everyone added to one video's list,
  YouTube/Google-Drive style. Adding emails only creates a share and sends
  the notification for the ones not already on that video's list — someone
  already on it is left untouched, no duplicate share and no re-sent email.
  Removing an email revokes its share immediately; a later re-invite of
  that same email is a fresh share, same as everywhere else in the app. A
  "Notify new people by email" checkbox (checked by default, matching
  Google Drive/YouTube's own sharing dialogs) lets an admin add someone
  without emailing them — the share is still fully live either way, only
  the notification is skipped. **Strictly scoped to shares the list itself
  created** — every share it makes is tagged (`privateList: true` in
  `lib/shares.js`), and the panel's listing, its add-dedup, and its Remove
  action all filter on that tag, so a link to the same video and person
  made from the ordinary Share or Bulk share button is a separate,
  independently-revocable record the list never sees and Remove never
  touches. Built on the existing shares hash, bundle grouping, and `share`
  rate-limit budget (`GET`/`POST`/`DELETE /api/admin/video-shares`) — no
  new Redis key, just one extra field on the shares this panel creates.
- **Admin "Clean up stale items" action on the Shares tab.** Expired and
  revoked share links, and bundle pages left with zero live items, already
  linger in Redis for up to 30 days (a grace window that exists solely so
  Extend/Restore keep working — see `lib/shares.js` / `lib/bundles.js`).
  A new one-click button (`POST /api/admin/cleanup`, admin-gated) now lets
  an admin permanently delete that backlog on demand instead of waiting it
  out; the button only appears, and shows a live count, when there's
  something stale to remove.
- **Admin geo bypass by email** — `ADMIN_GEO_BYPASS_EMAILS`, a new
  env-var-based list. A signed-in visitor whose email is on it always
  gets through the geo-location whitelist, regardless of country and with
  no enforcement toggle to flip (unlike `GEO_WHITELIST` /
  `ADMIN_GEO_WHITELIST`). Meant to be armed before traveling as a standing
  safety net, since it doesn't require knowing the destination country
  ahead of time.

### Performance

- **Share links moved from one Redis key per share to a single hash,
  cutting the Redis command cost of the Shares tab and every bulk action
  by 1-2 orders of magnitude.** Loading the Shares tab with 1000 shares
  used to cost ~1001 Redis commands (Upstash bills a multi-key `MGET` per
  key); it now costs 1 (`HGETALL`, a single-hash command billed once
  regardless of field count). Bulk revoke/unrevoke/delete/extend/resend of
  up to 100 links now cost 2 commands total (one batch read, one batch
  write) instead of several hundred. Bulk-extending shares that share a
  bundle also now extends that bundle's TTL once per unique bundle instead
  of once per share. **Action required before/at deploy:** run
  `node scripts/migrate-shares-to-hash.mjs --apply` once against
  production Redis to carry existing share links forward into the new
  storage shape — see `run-and-operate` section 2.1. Skipping this makes
  every share link created before the deploy stop resolving.

## [1.12.0] - 2026-07-22

Geo-location whitelist — the whole site can now be restricted to a set of
countries, with a separate env-var-based bypass list so a traveling admin
can never get locked out.

### Added

- **Geo-location whitelist** — two independent country whitelists, each read
  from an env var (`GEO_WHITELIST`, `ADMIN_GEO_WHITELIST`) so they can always
  be edited directly in Vercel, and each gated by its own Redis-backed
  enforcement toggle in the Settings tab (off by default, no redeploy
  needed): **Enforce GEO_WHITELIST** restricts the entire site — including
  login — to the listed countries; **Enforce ADMIN_GEO_WHITELIST bypass**
  lets a visitor from one of *those* countries through regardless of
  `GEO_WHITELIST`, so an admin traveling somewhere the main whitelist
  doesn't cover can add their current country to `ADMIN_GEO_WHITELIST` in
  Vercel and redeploy — without needing the app to be reachable to fix it
  any other way. Enforced in `proxy.js` against Vercel's
  `x-vercel-ip-country` request header, before the Auth0 middleware runs,
  with the toggles cached a few seconds per instance like the video-list
  cache. A blocked visitor sees a generic "not available in your region"
  page with no details about which countries are allowed. Both lists are
  shown read-only in the Settings tab (`lib/geo.js`, `lib/geoBlockedPage.js`,
  `pages/api/admin/settings.js`).

## [1.11.0] - 2026-07-22

Recoverable share revocation, durable bundle links, and per-viewer watch
history — an accidental revoke is no longer permanent by default, a
recipient's bundle link is always reachable from the admin UI, and viewers
(and admins, on their behalf) can see a full watch history, not just what's
still in progress.

### Added

- **Soft revoke, restore, and permanent delete for share links** — revoking
  a link now flags it in place instead of deleting it, so an accidental
  revoke can be undone with the same id/URL and no re-notification. The
  Shares tab shows a "Revoked" badge with **Restore** and **Delete
  permanently** actions; Extend and email-resend explicitly refuse a
  revoked link rather than silently reviving it (`lib/shares.js`'s
  `revokeShare` / `unrevokeShare` / `permanentlyDeleteShare`, `PATCH
  /api/admin/shares` for restore, `DELETE /api/admin/shares` with
  `{ permanent: true }` for permanent delete).
- **Persistent bundle-link access** — a "Bundle pages" section in the
  Shares tab lists every recipient's bundle with a durable "Copy bundle
  link" button, and the bulk-share creation result now also surfaces each
  new/updated bundle's link — not just a one-time toast at share-creation
  time (`pages/api/admin/share-bulk.js`'s `bundleResults`).
- **"My activity" page** — a per-viewer watch history page (`/activity`,
  linked from the nav) listing every video the viewer has made progress
  on, finished or not, most-recent first, with a resume/rewatch link and
  progress bar. Backed by `GET /api/progress?all=1`, the uncapped,
  all-videos counterpart to the existing capped continue-watching list.
  Admins get a "View as" dropdown (populated from the approved-viewer
  list) to look up any approved viewer's history the same way
  (admin-only, and the target must itself be an approved viewer or admin —
  `GET /api/progress?all=1&email=...`).

## [1.10.0] - 2026-07-21

Email watermark, per-video share analytics, and bulk video operations —
deterrence against re-sharing recordings, at-a-glance share performance per
video, and faster housekeeping across many videos at once.

### Added

- **Email watermark** — an overlay of the viewer's email and a timestamp,
  tiled across the player, as a deterrent against re-sharing recordings.
  Resolved per play with a layered, most-specific-wins order: a
  per-recipient **exemption** always wins (never watermarked, regardless of
  anything else); then a per-share **Always/Never** choice, set in the
  single and bulk share forms; then a per-video override, set from a select
  in the Videos tab; otherwise a global default toggle in Settings applies.
  Exemptions (any viewer or admin email) are managed from Settings. Applies
  to both private share-link playback and direct approved-viewer playback
  (`lib/watermark.js`'s `resolveWatermark`, `components/WatermarkOverlay.js`,
  `pages/api/admin/watermark-exempt.js`).
- **Per-video share analytics** — a collapsible panel in the Analytics tab,
  and a per-row "Stats" toggle in the Videos tab, both rolling up existing
  per-share tracking by video: link count, unique recipients, views,
  playback starts, completions and completion rate, and average
  furthest-percent watched. Reads only fields already stored on share
  records (`lib/shares.js`'s `rollupShareAnalyticsByVideo`, also exposed
  from `pages/api/admin/shares.js`'s existing GET) — no new tracking or
  extra Redis reads are added.
- **Bulk video operations** — multi-select rows in the Videos tab and
  **bulk delete** or **move to a collection** in one action, mirroring the
  bulk-share UX. Each video is processed independently — one failure never
  blocks the rest — with a per-item success/failure report
  (`pages/api/admin/videos.js`'s `bulk-delete` / `bulk-set-collection`
  actions).

## [1.9.0] - 2026-07-21

Bulk sharing and recipient bundles — share several videos with several
people in one action, see who actually watched (not just who opened the
link), and manage links in bulk from the Shares tab.

### Added

- **Bulk video sharing** — select multiple videos in the admin Videos tab and
  share them with multiple recipients in one request. Creates one
  independently-revocable link per video × recipient pair (up to 200 pairs
  per request), and sends each recipient a single email listing only their
  own links (`pages/api/admin/share-bulk.js`, `lib/email.js`'s
  `bulkShareEmailTemplate`).
- **Per-link view and playback tracking** — every share link now tracks a
  view count and last-viewed time (every watch-page load, not just the
  first), plus real-playback stats reported by the Bunny player's own
  events: play count, furthest percentage watched, and completion
  (`components/ShareTrackedPlayer.js`, `POST /api/share-track`,
  `lib/shares.js`'s `shareViewPatch`/`sharePlaybackPatch`). Distinguishes
  who opened a link from who actually watched.
- **One consolidated bundle page per recipient** — once a recipient has 2 or
  more active share links (from one bulk action or accumulated over
  separate actions), they're grouped into a single bundle
  (`lib/bundles.js`), viewable on one page at `/watch/bundle/[bundleId]`,
  gated by the same Auth0-login-plus-email-match check as an individual
  share link. The bundle record is a pure list of share ids — every item's
  title/status is read live from its own share record on each load, so
  revoking or letting one item expire is reflected instantly with no write
  to the bundle. The first-ever bundle for a recipient sweeps in their
  other already-live, not-yet-bundled shares. A recipient's first (and
  only) share still gets the existing plain single-link email; once
  bundled, every later notification (including resends) becomes one
  consolidated email listing everything currently live for them, with a
  link to the bundle page.
- **Extend a share link's expiry in place** — a new "Extend" action
  (`pages/api/admin/share-extend.js`, single or bulk with per-item
  success/failure reporting) pushes a link's expiry out without changing
  its id/URL and without re-notifying the recipient — the missing
  symmetric counterpart to Revoke. Works on an already-expired-but-not-
  revoked link (share records now outlive their nominal expiry by a
  30-day grace window so they can still be extended — see
  `lib/shares.js`'s `GRACE_SECONDS`/`isShareLive`); a revoked link has no
  record left, so Extend can never double as a silent un-revoke.
  Extending a bundled item also extends its bundle's expiry to match.
- **Bulk resend** — multi-select rows in the Shares tab and hit "Resend N"
  to (re)send the delivery email for every selected link in one action
  (`pages/api/admin/share-email.js` now accepts `{ ids }` alongside the
  existing single-`{ id }` shape). Each link is resent independently and
  reported success/failure on its own — one bad or expired link never
  blocks the rest. Selected rows that share a bundled recipient are
  grouped before sending so that recipient gets one consolidated email,
  not a duplicate per row.
- **Bulk revoke** — multi-select rows in the Shares tab and hit "Revoke N"
  to kill every selected link in one action (`pages/api/admin/shares.js`'s
  `DELETE` now accepts `{ ids }` alongside the existing single-`?id=`
  shape). Each link is revoked independently — one bad id never blocks
  the rest — and revocation stays idempotent, same as before: revoking an
  id that's already gone still reports success.

## [1.8.1] - 2026-07-16

Documentation-only release — no runtime code changed.

### Documentation

- **README rewritten and reorganized** — leads with a four-state access model
  table (anonymous / signed-in-not-approved / approved viewer / admin) and makes
  the fail-closed (access) and fail-open (infrastructure) posture explicit,
  including the signed embed-token formula. Consolidates the full operational
  reference: environment-variable groups with secret-generation commands
  (`openssl rand -hex 32`, `npx web-push generate-vapid-keys`), the one-time
  setup checklist, the Auth0 v4 migration note, a symptom-to-fix troubleshooting
  section, and Redis/Upstash scaling notes.
- **FEATURES reorganized by audience** (viewers / share links / admin /
  platform), refreshed against the current code, and re-stamped to v1.8.0
  content (it had been left at v1.7.0). Retains the "Known gaps / not yet
  implemented" section.
- **Skill library version drift reconciled** across `.claude/skills/`.
- Added `README.original.md` and `FEATURES.original.md` as verbatim backups of
  the pre-rewrite documents.

## [1.8.0] - 2026-07-15

### Added

- **Push notifications (Web Push)** — approved viewers opt in with a "Notify
  me" button and are notified automatically when a new video becomes ready
  (announced once per video, via an atomic Redis guard). Admins can send a
  manual broadcast from the Settings tab. Sends target only currently-approved
  viewers/admins; dead subscriptions (HTTP 404/410) are pruned automatically.
  Inert until `NEXT_PUBLIC_VAPID_PUBLIC_KEY` + `VAPID_PRIVATE_KEY` are set.
  Adds the `web-push` dependency and the service worker's `push` /
  `notificationclick` handlers.

## [1.7.0] - 2026-07-14

### Added

- **Installable PWA** — a web app manifest, app icons (standard + maskable),
  and Apple touch-icon/meta so the portal can be installed to a home screen and
  launched standalone. A minimal service worker (`public/sw.js`) makes it
  installable and caches only the static app icons — it deliberately never
  caches Auth0, `/api/*` responses, or signed video/thumbnail URLs.
- **Contributor skill library** (`.claude/skills/`) — 13 skills documenting the
  architecture contract, change-control gates, debugging playbook, security
  response, and more, plus runnable read-only diagnostic scripts. Documentation
  and tooling only; no runtime impact.

## [1.6.0] - 2026-07-07

First release.

A private, invite-only video portal built on Next.js 16 (Pages Router) and
React 19, hosted on Vercel, using bunny.net Stream for video storage/playback,
Auth0 for login, Upstash Redis for admin-managed data, and Resend for
automatic email delivery of private share links.

### Added

- **Authentication & access control** — Auth0 login gate on every page, a
  two-tier admin/approved-viewer model managed live from `/admin`, a
  server-side admin gate (`getServerSideProps` redirect + `403` on every
  `/api/admin/*` route), 30-minute idle auto sign-out, and sliding-window rate
  limiting on the video list, upload, and share-creation endpoints.
- **Homepage & viewer experience** — thumbnail grid (falls back to a title
  list without a CDN hostname configured), debounced search, collection
  filter chips, a Continue-watching strip with resume progress, pagination,
  admin-adjustable video count and custom ordering, and an admin-adjustable
  color palette with a no-flash pre-paint script.
- **Video playback & security** — every play uses a signed, time-limited
  bunny.net embed token generated fresh per request; no permanent or public
  video URL is ever used or exposed; thumbnails are CDN token-signed.
- **Video management (admin)** — browser-to-bunny.net TUS resumable upload
  with drag-and-drop, progress, and cancel/retry; encoding-status badges;
  rename, delete, drag-to-reorder, search; collections (create/delete/assign).
- **Private share links (admin)** — per-recipient one-off links with
  adjustable expiry (default 72h, capped at 30 days), automatic email
  delivery via Resend with a per-link opt-out, send/resend from the Shares
  tab, viewed-status tracking, instant revocation, and forced-login
  recipient-email matching that never reveals the intended recipient on a
  mismatch.
- **People & oversight (admin)** — approved-viewer management with bulk add,
  per-viewer last-seen time, an append-only activity/audit log, and an
  analytics dashboard (views, watch time, 30-day chart, most-watched).
- **Platform & quality** — opt-in Sentry error monitoring (client/server/edge,
  inert until a DSN is set), a GitHub Actions CI pipeline (lint + test +
  build on every push/PR to `main`), and Vitest smoke tests for auth, video
  ordering, theme helpers, and the share-email template.

### Performance

- Homepage now server-renders the first page of videos directly in
  `getServerSideProps` instead of fetching client-side after hydration,
  removing a full extra round trip.
- Multi-page bunny.net libraries fetch their remaining pages in parallel
  (previously sequential), and library reads are cached for 4 seconds per
  warm instance, invalidated immediately on any admin mutation.
- Search, collection filtering, and pagination now run entirely client-side
  against the already-fetched library, making them instant instead of
  round-tripping to the server on every keystroke or click.
- Removed `preload=true` from the signed embed URL so bunny.net's player no
  longer eagerly buffers video bytes before the viewer presses play.

### Known gaps

- No self-serve access-request flow — admins must know who to add.
- Access checks trust the Auth0 email claim; pair with sign-ups disabled (or
  `email_verified` enforcement) in the Auth0 tenant.
- Admins are configured via the `ADMIN_EMAILS` environment variable, not the
  UI.
- Captions/transcripts, comments/ratings, and scheduled publish/expiry are
  not implemented.

See [FEATURES.md](FEATURES.md) for the full, current feature list and
[README.md](README.md) for setup instructions.
