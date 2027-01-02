import Document, { Html, Head, Main, NextScript } from "next/document";
import { getAppIconVersion, getSiteName } from "../lib/store";
import { shortSiteName } from "../lib/siteName";
import { THEME_CACHE_KEY } from "../lib/theme-client";

// Embedding a value in a <script> is not the same as serializing it.
// JSON.stringify leaves "<" alone, so a value containing "</script>" would
// close the tag early, and it passes U+2028/U+2029 through, which older
// parsers read as line terminators inside a string literal. Escaping those
// three is what makes the output safe to paste into code — CodeQL flags the
// bare JSON.stringify as improper sanitization (js/bad-code-sanitization),
// and it is right to: the key below is a constant we control today, but the
// call site is what has to stay safe, not the value that happens to flow
// through it.
function jsLiteral(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003C")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

// Applies the cached palette before first paint so returning visitors never
// see a color flicker.
//
// Two things this used to get wrong, both now fixed:
//
// 1. It only checked that accent/accent2 were PRESENT, then handed them
//    straight to setProperty. They come from localStorage, which this script
//    cannot vouch for, so an unchecked string could be written into a CSS
//    custom property by whatever wrote that cache. Both values are now tested
//    against the same 6-digit hex shape lib/theme.js's isValidHex() enforces
//    on write; one bad value drops the cached palette entirely and the page
//    renders the default, exactly as a missing cache already did.
// 2. The storage key was hardcoded here while lib/theme-client.js exported its
//    own copy, under a comment telling the reader to keep the two in sync by
//    hand. It now imports THEME_CACHE_KEY, so they cannot drift.
const themeBoot = `(function(){try{var h=/^#[0-9a-fA-F]{6}$/,raw=localStorage.getItem(${jsLiteral(
  THEME_CACHE_KEY
)});if(!raw)return;var t=JSON.parse(raw);if(t&&h.test(t.accent)&&h.test(t.accent2)){var s=document.documentElement.style;s.setProperty("--accent",t.accent);s.setProperty("--accent-2",t.accent2);}}catch(e){}})();`;

const favicon =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#0f172a"/><path d="M12 9.5v13a1 1 0 0 0 1.53.85l10-6.5a1 1 0 0 0 0-1.7l-10-6.5A1 1 0 0 0 12 9.5z" fill="#38bdf8"/></svg>'
  );

function MarineDocument({ appleTitle, appleIcon }) {
  return (
    <Html lang="en">
      <Head>
        <link rel="icon" href={favicon} />
        <link rel="manifest" href="/manifest.webmanifest" />
        <meta name="theme-color" content="#0f172a" />
        <link rel="apple-touch-icon" href={appleIcon || "/apple-touch-icon.png"} />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        {/* iOS Safari's "Add to Home Screen" reads THIS tag for the
            home-screen label, not the manifest's name/short_name — it needs
            its own resolution so a rename reaches an iOS install too. */}
        <meta name="apple-mobile-web-app-title" content={appleTitle} />
        <script dangerouslySetInnerHTML={{ __html: themeBoot }} />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}

// Pages statically generated at BUILD time, not rendered per visit — a Redis
// read here could never reflect a later rename anyway (the HTML is already
// baked), so skip the network call for them rather than let a build-time
// Redis outage (real, or — as in CI — a deliberately unreachable dummy host)
// print a caught-but-alarming error into every build log. Next's automatic
// /404 is one. /downloads is the other, and the only page of ours: it has no
// getServerSideProps so that it can open with no connection. Every other page
// has one, so this list should stay this short.
const STATICALLY_GENERATED_PATHS = new Set(["/404", "/_error", "/downloads"]);

MarineDocument.getInitialProps = async (ctx) => {
  const initialProps = await Document.getInitialProps(ctx);
  if (STATICALLY_GENERATED_PATHS.has(ctx.pathname)) {
    return { ...initialProps, appleTitle: shortSiteName(null), appleIcon: null };
  }
  let appleTitle = shortSiteName(null);
  let appleIcon = null;
  // Read together, and each falls back on its own: the icon is the iOS
  // home-screen picture, as cosmetic as the name beside it.
  const [name, iconVersion] = await Promise.allSettled([getSiteName(), getAppIconVersion()]);
  if (name.status === "fulfilled") appleTitle = shortSiteName(name.value);
  else console.error("Could not load the site name for _document:", name.reason);
  if (iconVersion.status === "fulfilled" && iconVersion.value) {
    appleIcon = `/api/app-icon/180?v=${iconVersion.value}`;
  }
  return { ...initialProps, appleTitle, appleIcon };
};

export default MarineDocument;
