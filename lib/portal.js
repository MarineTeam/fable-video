// The seam between this repo and lib/features/*.
//
// The feature modules (series, notes, required viewing, digest, and so on) are
// the same code in the sibling portals. Everything that differs — how a caller
// is authorized, how the library is read, how Redis, mail and push are reached
// — is behind the functions here, so a feature never reaches past this file.
//
// It adds NO access rule of its own. Each function calls the repo's existing
// guard, and the order for a viewer is the watch page's: signed in, verified,
// approved, group scope, publish window (staff exempt). Region is enforced in
// proxy.js, in front of every route.
import { auth0 } from "./auth0";
import { blockedByEmailVerification, normalizeEmail } from "./auth";
import { redis, rawRedis, k as joinKey } from "./redis";
import { requireAccess, requireCapability, sessionEmail } from "./guard";
import { CAP, emailsHoldingCapability, hasCapability, publishedScope, resolveAccess } from "./roles";
import { groupId, listGroups as listGroupRecords, membersOfGroup } from "./groups";
import { isScoped, videoInScope } from "./staffScopeRules";
import { getScheduleMap, isLiveFor, viewerMayActOn } from "./schedule";
import { loadReview } from "./review";
import { getVideo, listAllVideosWithStatus, signEmbedUrl, thumbnailUrl, updateVideo, videoState } from "./bunny";
import { signedMp4Url } from "./bunnyMedia";
import { allowRequest } from "./ratelimit";
import { logAction, recentActions } from "./audit";
import { sendPushToEmails } from "./push";
import { emailEnabled, sendEmail } from "./email";
import { addViewers, getProgress, getSiteName, getViewerMeta, listViewers as listViewerRecords } from "./store";
import { isShareLive, listShares as listShareRecords } from "./shares";
import { getChapters, getNotes, getNotesMap, setChapters } from "./videoMeta";
import { forgetViewerData } from "./viewerData";
import { endAccess } from "./viewerRemoval";
import { displayName } from "./comments";
import {
  getTranscript,
  getTranscriptLanguages,
  setTranscript,
  setTranscriptLanguage,
  setTranscriptLanguages,
} from "./captionsStore";
import { normalizeSpoken } from "./search";

export { normalizeEmail, normalizeSpoken };
// One string, as the feature modules use it. "series" -> "fablevideo:series".
export const k = (name) => joinKey(name);
export const db = () => redis();
export const rawDb = () => rawRedis();
export const KEY_PREFIX = joinKey("");
export const LOGIN_URL = "/auth/login";
export { watchHref } from "./watchPath";
export { loadReview } from "./review";

// The names the features use -> this repo's capabilities. No new capability
// exists for any of them: each is the one that already covers that kind of act.
const CAPS = {
  videosManage: CAP.VIDEOS_MANAGE,
  commentsManage: CAP.COMMENTS_MANAGE,
  viewersRead: CAP.VIEWERS_READ,
  sharesRead: CAP.SHARES_READ,
  analyticsRead: CAP.ANALYTICS_READ,
  auditRead: CAP.AUDIT_READ,
  groupsManage: CAP.GROUPS_MANAGE,
};

// --- Who is calling ---------------------------------------------------------

// Groups here are viewer tags.
async function groupIdsOf(email) {
  try {
    const meta = await getViewerMeta(email);
    return (meta?.tags || []).map(groupId);
  } catch {
    return [];
  }
}

const viewerCtx = async (access) => ({
  email: access.email,
  owner: access.owner,
  staff: access.staff,
  groupIds: await groupIdsOf(access.email),
  access,
});

// A signed-in, approved viewer, or null after the guard has already answered.
export async function requireViewerCtx(req, res) {
  const access = await requireAccess(req, res);
  return access ? viewerCtx(access) : null;
}

// The same access decision for an address with no session — used when something
// is about to be SENT to that person. Null when they are not approved. Region
// is not checked: there is no request to read a country from, and opening what
// was sent goes through the ordinary gate.
export async function ctxForEmail(raw) {
  const email = normalizeEmail(raw);
  if (!email) return null;
  const access = await resolveAccess(email);
  return access.approved ? viewerCtx(access) : null;
}

// For getServerSideProps. Returns { redirect } or { props } for PortalShell.
export async function pageViewer({ req, resolvedUrl }) {
  const session = await auth0.getSession(req);
  const email = session?.user?.email ? normalizeEmail(session.user.email) : null;
  if (!email) {
    return {
      redirect: { destination: `${LOGIN_URL}?returnTo=${encodeURIComponent(resolvedUrl)}`, permanent: false },
    };
  }
  const home = { redirect: { destination: "/", permanent: false } };
  if (blockedByEmailVerification(session.user)) return home;
  const access = await resolveAccess(email);
  if (!access.approved) return home;
  return {
    props: {
      user: { email, name: session.user.name || email },
      isAdmin: access.staff,
      siteName: await siteName(),
    },
  };
}

// The browser's own session, children's mode or not: only for starting and
// ending that mode.
export const currentSession = (req, res) => auth0.getAnySession(req, res);

// A child in a browser a parent has handed over, or null after a refusal. The
// parent must still be let in; the child has what an ordinary viewer in the
// parent's groups has, whatever role the parent holds.
export async function requireKidCtx(req, res) {
  const kid = await auth0.getKid(req, res);
  const refuse = (status, error) => {
    res.status(status).json({ error });
    return null;
  };
  const email = normalizeEmail(kid?.session.user?.email);
  if (!email) return refuse(401, "Login required");
  if (blockedByEmailVerification(kid.session.user)) return refuse(403, "Verify your email address, then sign in again");
  const ctx = await ctxForEmail(email);
  if (!ctx) return refuse(403, "Not approved");
  // A member of staff's list is not narrowed to what is published; a child's is.
  const videoScope = ctx.staff ? await publishedScope(ctx.access.videoScope, ctx.access.groupIds) : ctx.access.videoScope;
  ctx.access = { ...ctx.access, videoScope, staff: false, owner: false };
  return { ...ctx, owner: false, staff: false, session: kid.session, profile: kid.profile };
}

// For the children's page.
export async function pageKid({ req, res }) {
  return (await auth0.getKid(req, res)) ? { props: {} } : { redirect: { destination: "/", permanent: false } };
}
// A signed, short-lived address of the player, for somebody who may watch.
export const embedUrl = (guid) => signEmbedUrl(guid);

// A staff member holding `cap` (a CAPS name, or "owner"), or null after a 403.
// `unscoped` refuses group-scoped staff: for anything portal-wide.
// "any" asks only that they hold something CAPS lists: for the Tools tab, whose
// sections each have their own gate.
export async function requireStaffCtx(req, res, cap, { unscoped = false } = {}) {
  const access = await requireCapability(
    req,
    res,
    CAPS[cap] || (await anyHeld(cap, req)) || CAP.ROLES_MANAGE
  );
  if (!access) return null;
  if ((cap === "owner" && !access.owner) || (unscoped && isScoped(access))) {
    res.status(403).json({ error: "You don't have permission to do that" });
    return null;
  }
  return staffCtx(access);
}

async function anyHeld(cap, req) {
  const email = cap === "any" ? await sessionEmail(req) : null;
  if (!email) return null;
  const access = await resolveAccess(email);
  return Object.values(CAPS).find((name) => hasCapability(access, name));
}

function staffCtx(access) {
  return {
    email: access.email,
    owner: access.owner,
    isStaff: Boolean(access.staff),
    scoped: isScoped(access),
    can: (name) => (name === "owner" ? access.owner : hasCapability(access, CAPS[name])),
    videoAllowed: (video) => videoInScope(access, video?.guid),
  };
}

// What an address may do as staff, with no session. For notifications.
export async function staffCtxForEmail(email) {
  return staffCtx(await resolveAccess(normalizeEmail(email)));
}

// --- The library ------------------------------------------------------------

const shape = (video, schedules = {}, review = null) => ({
  guid: video.guid,
  title: video.title || "Untitled",
  length: video.length || 0,
  collectionId: video.collectionId || "",
  dateUploaded: video.dateUploaded || null,
  // When it became watchable: uploaded, published, and inside its window.
  publishedAt: latest(video.dateUploaded, schedules[video.guid]?.publishAt, review?.entries[video.guid]?.at),
  thumbnail: thumbnailUrl(video),
});

function latest(...dates) {
  const times = dates.map((v) => (v ? new Date(v).getTime() : NaN)).filter(Number.isFinite);
  return times.length ? new Date(Math.max(...times)).toISOString() : null;
}

const inVideoScope = (access, guid) =>
  access.videoScope === null || (Array.isArray(access.videoScope) && access.videoScope.includes(guid));

const isGuid = (value) => typeof value === "string" && /^[0-9a-f-]{10,64}$/i.test(value);

// One video as this viewer may watch it, or null. Null covers missing, out of
// scope and outside the window alike, so a caller can only answer 404.
export async function visibleVideo(ctx, guid) {
  if (!isGuid(guid) || !inVideoScope(ctx.access, guid)) return null;
  if (!(await viewerMayActOn(ctx.access, guid))) return null;
  return anyVideo(guid);
}

// Any video by id, with no viewer check. Staff routes only, after videoAllowed.
export async function anyVideo(guid) {
  if (!isGuid(guid)) return null;
  try {
    const video = await getVideo(guid);
    return video?.guid ? shape(video) : null;
  } catch {
    return null;
  }
}

// A signed address of the video's ordinary file, which stops working
// after ttlSeconds, or null. Listening, saving for offline and the audio job
// use it (lib/features/listening.js), each after its own check of who may.
export async function videoFileUrl(guid, ttlSeconds) {
  return isGuid(guid) ? signedMp4Url(guid, { ttlSeconds }) : null;
}

// The whole library once, to be narrowed per person by visibleFrom(). Split so
// a job covering many people reads bunny a single time. An unreadable schedule
// is no constraint, exactly as in lib/videoList.js.
export async function loadLibrary() {
  const [library, schedules, review] = await Promise.all([
    listAllVideosWithStatus(),
    getScheduleMap().catch(() => ({})),
    loadReview(),
  ]);
  return {
    videos: library.videos.filter((video) => videoState(video) === "ready"),
    truncated: Boolean(library.truncated),
    schedules,
    review,
  };
}

export async function visibleFrom(library, ctx) {
  const now = Date.now();
  return library.videos
    .filter(
      (video) =>
        inVideoScope(ctx.access, video.guid) &&
        (ctx.staff || isLiveFor(library.schedules[video.guid], ctx.access.groupIds, now))
    )
    .map((video) => shape(video, library.schedules, library.review));
}

export async function visibleVideos(ctx) {
  const library = await loadLibrary();
  return { videos: await visibleFrom(library, ctx), truncated: library.truncated };
}

// For staff pickers: everything, as the library lists it.
export async function allVideos() {
  const library = await loadLibrary();
  return library.videos.map((video) => shape(video, library.schedules, library.review));
}

export const videoNotes = (guid) => getNotes(guid);
export const allNotes = () => getNotesMap(); // guid -> notes
export const renameVideo = (guid, title) => updateVideo(guid, { title });
// [{ at, label }], seconds from the start.
export const chaptersOf = async (guid) => (await getChapters(guid)).map(({ t, label }) => ({ at: t, label }));
export const saveChapters = (guid, list) => setChapters(guid, list.map(({ at, label }) => ({ t: at, label })));

// --- People and groups ------------------------------------------------------

export async function listGroups() {
  const [groups, viewers] = await Promise.all([listGroupRecords(), listViewerRecords()]);
  return groups.map((group) => ({
    id: group.id,
    name: group.name,
    members: membersOfGroup(viewers, group.name).map((m) => (typeof m === "string" ? m : m.email)),
  }));
}

export async function listViewers() {
  return (await listViewerRecords()).map((viewer) => ({
    email: viewer.email,
    addedAt: viewer.addedAt,
    lastSeen: viewer.lastSeen,
    groups: viewer.tags,
  }));
}

// Approves plain viewers; -> how many were new. Written to the audit log.
export async function approveViewers(emails, actor) {
  const added = await addViewers(emails, actor);
  await logAction(actor, "viewer.add", emails.slice(0, 10).join(", "));
  return added;
}
// What was recorded about them first, as in api/admin/viewers.js. Never for
// staff: their access does not come from the viewer list.
export async function removeViewer(email, actor) {
  await forgetViewerData(email);
  await endAccess(email);
  await logAction(actor, "viewer.remove", email);
}

// Owners included.
export const moderatorEmails = () => emailsHoldingCapability(CAP.COMMENTS_MANAGE);

// --- Progress, shares, audit ------------------------------------------------

// guid -> { seconds, duration, title, updatedAt }
export async function progressOf(email) {
  const out = {};
  for (const [guid, entry] of Object.entries(await getProgress(email))) {
    out[guid] = {
      seconds: Number(entry?.t) || 0,
      duration: Number(entry?.d) || 0,
      title: entry?.title || "",
      updatedAt: entry?.at || null,
    };
  }
  return out;
}

export async function listShares() {
  return (await listShareRecords()).map((share) => ({
    videoId: share.videoId,
    email: share.email,
    createdAt: share.createdAt || null,
    expiresAt: share.expiresAt || null,
    status: share.revoked ? "revoked" : isShareLive(share) ? "active" : "expired",
  }));
}

export const auditEntries = () => recentActions(1000);
export const audit = (actor, action, detail) => logAction(actor, action, detail);

// --- Transcripts ------------------------------------------------------------

export const transcriptLanguages = (guid) => getTranscriptLanguages(guid);
export const transcriptCues = (guid, lang = null) => getTranscript(guid, lang);

// Which languages a video has, and which the default track is in.
export const saveTranscriptLanguages = (guid, original, all) => setTranscriptLanguages(guid, original, all);

// Writes cues back to whichever track they came from. Throws when not stored.
export async function saveTranscriptCues(guid, lang, cues) {
  const { default: fallback } = await getTranscriptLanguages(guid);
  if (!lang || lang === fallback) await setTranscript(guid, cues);
  else await setTranscriptLanguage(guid, lang, cues);
}

// --- Limits, mail, push, naming ---------------------------------------------

// `perHour` requests an hour for one person in one bucket. Fails open.
export const allowHourly = (bucket, email, perHour) => allowRequest(bucket, email, perHour, "1 h");

export const mailEnabled = () => emailEnabled();
// { to, subject, html, text, headers } -> true when accepted.
export async function sendMail(message) {
  try {
    await sendEmail(message);
    return true;
  } catch (err) {
    console.error("Could not send an email:", err);
    return false;
  }
}

// Best-effort; only devices that turned notifications on receive anything.
export async function sendPush(emails, { title, body, url }) {
  if (!emails.length) return;
  await sendPushToEmails(emails, { title, body, url });
}

// A name is cosmetic: an unreadable one falls back rather than failing a page.
export async function siteName() {
  return getSiteName().catch(() => null);
}

export const appBaseUrl = () => (process.env.APP_BASE_URL || "").trim().replace(/\/+$/, "");
export const signingSecret = () => process.env.AUTH0_SECRET || "";

// The name other viewers see beside something this person wrote.
export async function sessionDisplayName(req, res, email) {
  try {
    return displayName((await auth0.getSession(req))?.user?.name || "", email);
  } catch {
    return displayName("", email);
  }
}
