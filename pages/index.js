// Homepage: thumbnail grid (or title list when thumbnails are not
// configured), debounced search, collection filter chips, a continue-watching
// strip with progress bars, and pagination. The whole (admin-capped) library
// is fetched once — search/filter/pagination happen instantly against it in
// the browser, no round trip per keystroke or chip click. Search matches
// sermon notes as well as titles. Login is enforced server-side; unapproved
// users see a clear message and no video data.
import { useCallback, useEffect, useMemo, useState } from "react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import AppShell from "../components/AppShell";
import HomeExtras from "../components/features/HomeExtras";
import MeaningSearch from "../components/features/MeaningSearch";
import SearchMoment, { momentHref, useMoments } from "../components/features/SearchMoment";
import { PlayIcon, SearchIcon } from "../components/icons";
import { auth0 } from "../lib/auth0";
import { blockedByEmailVerification, normalizeEmail } from "../lib/auth";
import { resolveAccess } from "../lib/roles";
import { getAccessRequest } from "../lib/accessRequests";
import { pageTitle } from "../lib/siteName";
import { getSiteName } from "../lib/store";
import { fetchVideoLibrary } from "../lib/videoList";
import { videoMatchesQuery } from "../lib/notes";
import { linkedQuery } from "../lib/search";
import { withMonitorPage } from "../lib/monitor";

const PER_PAGE = 10;

async function gssp({ req, resolvedUrl }) {
  const session = await auth0.getSession(req);
  const email = session?.user?.email ? normalizeEmail(session.user.email) : null;
  if (!email) {
    return {
      redirect: {
        destination: `/auth/login?returnTo=${encodeURIComponent(resolvedUrl)}`,
        permanent: false,
      },
    };
  }
  // A cosmetic value: an unreadable name falls back to the env/default one
  // rather than failing the page.
  const siteName = await getSiteName().catch(() => null);

  // An unverified email is refused before any access lookup: whatever the
  // roles hash says, we don't yet trust that this person owns this address.
  if (blockedByEmailVerification(session.user)) {
    return {
      props: {
        user: { email, name: session.user.name || email },
        admin: false,
        approved: false,
        unverified: true,
        siteName,
        requestStatus: null,
        initialVideos: null,
        initialThumbnails: false,
      },
    };
  }

  // resolveAccess fails closed internally — a Redis error yields an
  // unapproved, unprivileged result rather than leaking the library.
  const access = await resolveAccess(email);
  const admin = access.staff;
  const approved = access.approved;

  // An unapproved visitor's panel needs to know whether they already asked,
  // so it can show the outcome instead of offering the button again.
  let requestStatus = null;
  if (!approved) {
    try {
      requestStatus = (await getAccessRequest(email))?.status || null;
    } catch {
      // Best-effort — worst case they see the button and the POST tells them
      // they've already asked.
    }
  }

  // Fetch the library server-side so it's already in the HTML — otherwise
  // the client waits for hydration, then a whole extra fetch/bunny.net
  // round trip, before anything appears.
  let initialVideos = null;
  let initialThumbnails = false;
  if (approved) {
    try {
      const data = await fetchVideoLibrary(access.videoScope, { groupIds: access.groupIds });
      initialVideos = data.videos;
      initialThumbnails = data.thumbnails;
    } catch {
      // Leave initialVideos null — the client will fetch on mount instead.
    }
  }

  return {
    props: {
      user: { email, name: session.user.name || email },
      admin,
      approved,
      unverified: false,
      siteName,
      requestStatus,
      initialVideos,
      initialThumbnails,
    },
  };
}

export const getServerSideProps = withMonitorPage(gssp);

function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

// Shown when REQUIRE_VERIFIED_EMAIL is on and this session's email claim
// isn't verified. Deliberately separate from NotApproved: the fix is theirs
// to make (check your inbox), not the admin's.
function NotVerified({ user }) {
  return (
    <div className="center-panel">
      <div className="card narrow-card">
        <h1 className="panel-title">Verify your email address</h1>
        <p className="muted">
          You&apos;re signed in as <strong>{user.email}</strong>, but that
          address hasn&apos;t been verified yet. Check your inbox for the
          verification link, then sign in again.
        </p>
        <a href="/auth/logout" className="btn btn-ghost">
          Sign out
        </a>
      </div>
    </div>
  );
}

function NotApproved({ user, requestStatus }) {
  const [status, setStatus] = useState(requestStatus);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/access-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not send your request");
      setStatus(data.status || "pending");
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <div className="center-panel">
      <div className="card narrow-card">
        <h1 className="panel-title">Your account isn&apos;t approved yet</h1>
        <p className="muted">
          You&apos;re signed in as <strong>{user.email}</strong>, but this
          address hasn&apos;t been approved to view the video library.
        </p>

        {status === "pending" ? (
          <div className="notice notice-ok">
            Your request has been sent. You&apos;ll get access once an admin
            approves it.
          </div>
        ) : status === "denied" ? (
          // Deliberately not phrased as "denied" — the person can't act on
          // that, and an admin may simply not have recognized the address.
          <div className="notice">
            Your request has been reviewed. If you were expecting access,
            contact the person who invited you.
          </div>
        ) : (
          <form onSubmit={submit} className="stack">
            <p className="muted small">
              Ask for access, and optionally say who you are so the admin can
              place you.
            </p>
            <textarea
              className="input textarea"
              rows={3}
              maxLength={300}
              placeholder="Optional — e.g. deck crew, joined in March"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              aria-label="Optional note for the admin"
            />
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "Sending…" : "Request access"}
            </button>
            {error ? <div className="notice notice-error">{error}</div> : null}
          </form>
        )}

        <a href="/auth/logout" className="btn btn-ghost">
          Sign out
        </a>
      </div>
    </div>
  );
}

// Saved videos, newest saved first. Shaped like ContinueWatching below but
// deliberately WITHOUT its progress bar: most saved videos have never been
// opened, and an empty track reads as "0% watched" rather than "not started".
function MyList({ items, thumbnails }) {
  if (!items.length) return null;
  return (
    <section className="cw-section">
      <h2 className="section-title">My list</h2>
      <div className="cw-strip">
        {items.map((item) => (
          <Link key={item.id} href={`/watch/video/${item.id}`} className="cw-card">
            {thumbnails && item.thumbnail ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.thumbnail} alt="" className="cw-thumb" />
            ) : (
              <div className="cw-thumb cw-thumb-fallback">
                <PlayIcon size={20} />
              </div>
            )}
            <div className="cw-meta">
              <span className="cw-title">{item.title}</span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

function ContinueWatching({ items, thumbnails }) {
  if (!items.length) return null;
  return (
    <section className="cw-section">
      <h2 className="section-title">Continue watching</h2>
      <div className="cw-strip">
        {items.map((item) => (
          <Link
            key={item.videoId}
            href={`/watch/video/${item.videoId}`}
            className="cw-card"
          >
            {thumbnails && item.thumbnail ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.thumbnail} alt="" className="cw-thumb" />
            ) : (
              <div className="cw-thumb cw-thumb-fallback">
                <PlayIcon size={20} />
              </div>
            )}
            <div className="cw-meta">
              <span className="cw-title">{item.title}</span>
              <span className="muted small">
                Resume at {formatDuration(item.t)}
              </span>
            </div>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{ width: `${Math.min(100, (item.t / item.d) * 100)}%` }}
              />
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

export default function Home({
  user,
  admin,
  approved,
  unverified,
  siteName,
  requestStatus,
  initialVideos,
  initialThumbnails,
}) {
  const [allVideos, setAllVideos] = useState(initialVideos);
  const [thumbnails, setThumbnails] = useState(initialThumbnails);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const router = useRouter();

  // A link can open the library already searched — the watch page's passage
  // links do (/?q=Philippians%202). Read once the router has the URL, and
  // applied to both states so the results appear without waiting out the
  // typing debounce.
  const linked = router.isReady ? linkedQuery(router.query.q) : "";
  useEffect(() => {
    if (!linked) return;
    setQuery(linked);
    setDebouncedQuery(linked);
  }, [linked]);
  const [collection, setCollection] = useState("");
  const [collections, setCollections] = useState([]);
  const [continueItems, setContinueItems] = useState([]);
  const [savedItems, setSavedItems] = useState([]);
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");

  const refreshLibrary = useCallback(async () => {
    try {
      const res = await fetch("/api/videos");
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not load videos");
      setAllVideos(data.videos);
      setThumbnails(data.thumbnails);
      setError("");
    } catch (err) {
      setError(err.message);
      setAllVideos([]);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 350);
    return () => clearTimeout(timer);
  }, [query]);

  // Jump back to page 1 whenever the filters change.
  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, collection]);

  useEffect(() => {
    if (!approved || allVideos !== null) return; // SSR already provided it
    refreshLibrary();
  }, [approved, allVideos, refreshLibrary]);

  useEffect(() => {
    if (!approved) return;
    fetch("/api/collections")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setCollections(data?.collections || []))
      .catch(() => {});
    fetch("/api/progress")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setContinueItems(data?.items || []))
      .catch(() => {});
    fetch("/api/mylist")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setSavedItems(data?.videos || []))
      .catch(() => {});
  }, [approved]);

  // Video ids whose TRANSCRIPT matches the current query. Titles and notes are
  // searched in the browser against the list already in hand; transcripts
  // cannot be, because they are tens of kilobytes each and would put megabytes
  // into every page load to serve a search most visits never run. So this one
  // dimension asks the server, and only for ids.
  // What the SERVER found: the whole authorized library, not just the page
  // this browser is holding. Local matching still runs first and unchanged, so
  // results for the loaded page appear the instant a key is pressed and these
  // fill in behind them — the search never feels like it is waiting on a
  // network round trip, which was the reason it was client-side to begin with.
  const [remote, setRemote] = useState(null);

  // "Browse by book": the books this viewer's library cites. Fetched once;
  // an empty or failed answer simply hides the row — it is a way in to
  // search, not something the page depends on.
  const [books, setBooks] = useState([]);
  useEffect(() => {
    if (!approved) return;
    fetch("/api/passages")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setBooks(data?.books || []))
      .catch(() => {});
  }, [approved]);

  // A book is searched by its name, which the passage search reads as the
  // whole book — so the result is exactly the videos counted here.
  const browseBook = (book) => {
    setQuery(book);
    setDebouncedQuery(book);
  };

  useEffect(() => {
    if (!debouncedQuery) {
      setRemote(null);
      return undefined;
    }
    let cancelled = false;
    fetch(`/api/search?q=${encodeURIComponent(debouncedQuery)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled) setRemote(data || null);
      })
      // The server half is EXTRA reach, not the search itself. A failure
      // quietly leaves the instant local search working rather than emptying
      // a result list the viewer can see is wrong.
      .catch(() => {
        if (!cancelled) setRemote(null);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery]);

  const loading = allVideos === null;

  const filtered = useMemo(() => {
    if (loading) return [];

    // The loaded page, matched locally on title and notes exactly as before.
    // This is a narrowing of an already-authorized list — the server decided
    // what is in it (group scope, schedule) — so it can never surface a video
    // the viewer may not see.
    const local = allVideos.filter((video) => videoMatchesQuery(video, debouncedQuery));

    // Everything else the server found, which is the point of this feature:
    // a video past the homepage cap used to be unfindable. Its scope and
    // schedule filtering is load-bearing (see pages/api/search.js) — unlike
    // the local half, these are videos this browser did not already hold.
    const seen = new Set(local.map((video) => video.id));
    const extra = (remote?.videos || []).filter((video) => !seen.has(video.id));

    // Library order across both halves rather than "local first": the admin
    // arranged the library deliberately, and a result list that puts the
    // loaded page first would reshuffle it for reasons the viewer cannot see.
    const order = new Map(allVideos.map((video, index) => [video.id, index]));
    const merged = [...local, ...extra].sort(
      (a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity)
    );

    return collection ? merged.filter((video) => video.collectionId === collection) : merged;
  }, [allVideos, debouncedQuery, collection, loading, remote]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const videos = filtered.slice((safePage - 1) * PER_PAGE, safePage * PER_PAGE);

  const moments = useMoments(debouncedQuery, videos.map((video) => video.id));

  if (!approved) {
    return (
      <AppShell user={user} admin={admin} siteName={siteName}>
        <Head>
          <title>
            {pageTitle(unverified ? "Verify your email" : "Not approved", siteName)}
          </title>
        </Head>
        {unverified ? (
          <NotVerified user={user} />
        ) : (
          <NotApproved user={user} requestStatus={requestStatus} />
        )}
      </AppShell>
    );
  }

  return (
    <AppShell user={user} admin={admin} canNotify siteName={siteName}>
      <Head>
        <title>{pageTitle("Library", siteName)}</title>
      </Head>

      <div className="page-head">
        <h1 className="page-title">Video library</h1>
        <div className="search-box">
          <SearchIcon size={15} />
          <input
            type="search"
            className="search-input"
            placeholder="Search videos…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search videos by title"
          />
        </div>
      </div>

      {books.length > 0 ? (
        <details className="book-browse">
          <summary>Browse by book</summary>
          <div className="chip-row">
            {books.map(({ book, count }) => (
              <button
                key={book}
                type="button"
                className={`chip ${query === book ? "chip-active" : ""}`}
                onClick={() => browseBook(book)}
              >
                {book} <span className="book-count">{count}</span>
              </button>
            ))}
          </div>
        </details>
      ) : null}

      {collections.length > 0 ? (
        <div className="chip-row">
          <button
            type="button"
            className={`chip ${collection === "" ? "chip-active" : ""}`}
            onClick={() => setCollection("")}
          >
            All
          </button>
          {collections.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`chip ${collection === c.id ? "chip-active" : ""}`}
              onClick={() => setCollection(collection === c.id ? "" : c.id)}
            >
              {c.name}
            </button>
          ))}
        </div>
      ) : null}

      {!debouncedQuery && !collection ? (
        <>
          <HomeExtras />
          {/* Above continue-watching: this is what the viewer CHOSE, that is
              what they happened to start. */}
          <MyList items={savedItems} thumbnails={thumbnails} />
          <ContinueWatching items={continueItems} thumbnails={thumbnails} />
        </>
      ) : null}

      {error ? <div className="notice notice-error">{error}</div> : null}

      {/* Told, not silently dropped: a search that matched more than one page
          of results should say so rather than letting the viewer conclude the
          library holds only what is shown. */}
      {remote?.libraryTruncated ? (
        <div className="muted small">
          This search covers the newest 1,000 videos in the library; older ones are not included.
        </div>
      ) : null}
      {remote?.truncated ? (
        <div className="muted small">
          Showing the first {remote.videos.length} of {remote.total} matches — narrow the
          search to see the rest.
        </div>
      ) : null}

      <MeaningSearch query={debouncedQuery} />
      {loading ? (
        <div className="muted loading-note">Loading videos…</div>
      ) : videos.length === 0 ? (
        <div className="card empty-state">
          {debouncedQuery || collection
            ? "No videos match your filters."
            : "No videos are available yet."}
        </div>
      ) : thumbnails ? (
        <div className="video-grid">
          {videos.map((video) => (
            <Link
              key={video.id}
              href={momentHref(video.id, moments[video.id])}
              className="video-card"
            >
              <div className="thumb-wrap">
                {video.thumbnail ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={video.thumbnail} alt="" className="thumb" />
                ) : (
                  <div className="thumb thumb-fallback" />
                )}
                <span className="play-overlay">
                  <PlayIcon size={22} />
                </span>
                {video.length ? (
                  <span className="duration-tag">{formatDuration(video.length)}</span>
                ) : null}
              </div>
              <span className="video-card-title">
                {video.title}
                <SearchMoment moment={moments[video.id]} />
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="video-list card">
          {videos.map((video) => (
            <Link
              key={video.id}
              href={momentHref(video.id, moments[video.id])}
              className="video-list-row"
            >
              <span className="video-list-play">
                <PlayIcon size={14} />
              </span>
              <span className="video-list-title">
                {video.title}
                <SearchMoment moment={moments[video.id]} />
              </span>
              {video.length ? (
                <span className="muted small">{formatDuration(video.length)}</span>
              ) : null}
            </Link>
          ))}
        </div>
      )}

      {!loading && totalPages > 1 ? (
        <div className="pager">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            ← Previous
          </button>
          <span className="muted small">
            Page {safePage} of {totalPages}
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next →
          </button>
        </div>
      ) : null}
    </AppShell>
  );
}
