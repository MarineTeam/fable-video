// Automatic email delivery of private share links, via the Resend REST API
// (https://resend.com — works out of the box on Vercel, no SDK needed).
// Inert until RESEND_API_KEY and EMAIL_FROM are configured: share creation
// still works and the admin falls back to copying the link manually.

import { recordExternal } from "./monitor";
import { resolveSiteName } from "./siteName";
// Safe as a static import: lib/email.js is only ever imported by API routes
// (never a client component), so pulling lib/store.js's Redis dependency in
// here doesn't reach the browser bundle.
import { getSiteName } from "./store";

const RESEND_ENDPOINT = "https://api.resend.com/emails";

const env = (name) => (process.env[name] || "").trim();

export function emailEnabled() {
  return Boolean(env("RESEND_API_KEY") && env("EMAIL_FROM"));
}

export function emailFrom() {
  return env("EMAIL_FROM") || null;
}

// The env-only name. Kept synchronous and Redis-free as the fallback for
// callers that can't await (and for the admin Settings panel's read-only
// display of what the environment provides). The admin-set name lives in
// Redis and is injected into the templates by the send functions below.
export function siteName() {
  return resolveSiteName(null);
}

// Resolves the admin-set name, falling back to the env/default one. A name is
// cosmetic: an unreadable one must never stop an email going out.
async function resolveSiteNameForEmail() {
  try {
    return await getSiteName();
  } catch (err) {
    console.error("Could not read the site name for an email:", err);
    return siteName();
  }
}

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendEmail({ to, subject, html, text, headers }) {
  if (!emailEnabled()) {
    throw new Error("Email is not configured (set RESEND_API_KEY and EMAIL_FROM)");
  }
  const payload = { from: env("EMAIL_FROM"), to: [to], subject, html, text };
  const replyTo = env("EMAIL_REPLY_TO");
  if (replyTo) payload.reply_to = replyTo;
  // Message headers (List-Unsubscribe on the weekly digest), not HTTP ones.
  if (headers) payload.headers = headers;

  const start = process.hrtime.bigint();
  const res = await fetch(RESEND_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env("RESEND_API_KEY")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  }).finally(() => {
    recordExternal("resend /emails", Number(process.hrtime.bigint() - start) / 1e6);
  });
  if (!res.ok) {
    let message = `status ${res.status}`;
    try {
      const data = await res.json();
      if (data?.message) message = data.message;
    } catch {
      // keep the status-based message
    }
    throw new Error(`Email delivery failed: ${message}`);
  }
  return res.json();
}

export function shareEmailTemplate({ recipient, videoTitle, url, expiresAt, site: injected }) {
  const site = resolveSiteName(injected);
  const expires = new Date(expiresAt);
  const expiresText = Number.isNaN(expires.getTime())
    ? "soon"
    : expires.toUTCString();

  const subject = `${site} — a video has been shared with you: ${videoTitle}`;

  const text = [
    `A video on ${site} has been shared with you.`,
    "",
    `Video: ${videoTitle}`,
    `Watch it here: ${url}`,
    "",
    `This private link expires ${expiresText}.`,
    `It only works when you sign in as ${recipient}.`,
    "",
    "If you were not expecting this, you can ignore this email.",
  ].join("\n");

  const safeTitle = escapeHtml(videoTitle);
  const safeRecipient = escapeHtml(recipient);
  const safeUrl = escapeHtml(url);
  const safeSite = escapeHtml(site);

  const html = `<!DOCTYPE html>
<html>
  <body style="margin:0;padding:0;background-color:#f1f5f9;font-family:Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f9;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
            <tr>
              <td style="background-color:#0f172a;padding:20px 32px;">
                <span style="color:#e2e8f0;font-size:16px;font-weight:bold;letter-spacing:0.4px;">${safeSite}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:32px;">
                <p style="margin:0 0 8px;color:#475569;font-size:14px;">A video has been shared with you.</p>
                <h1 style="margin:0 0 24px;color:#0f172a;font-size:22px;line-height:1.3;">${safeTitle}</h1>
                <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 28px;">
                  <tr>
                    <td style="border-radius:8px;background-color:#0284c7;">
                      <a href="${safeUrl}" style="display:inline-block;padding:12px 28px;color:#ffffff;font-size:15px;font-weight:bold;text-decoration:none;">Watch the video</a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 6px;color:#64748b;font-size:13px;line-height:1.6;">
                  This private link expires <strong>${escapeHtml(expiresText)}</strong>.
                </p>
                <p style="margin:0 0 6px;color:#64748b;font-size:13px;line-height:1.6;">
                  It only works when you sign in as <strong>${safeRecipient}</strong>.
                </p>
                <p style="margin:16px 0 0;color:#94a3b8;font-size:12px;line-height:1.6;">
                  If the button does not work, copy this address into your browser:<br />
                  <a href="${safeUrl}" style="color:#0284c7;word-break:break-all;">${safeUrl}</a>
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 32px;background-color:#f8fafc;border-top:1px solid #e2e8f0;">
                <p style="margin:0;color:#94a3b8;font-size:12px;line-height:1.6;">
                  This message was sent automatically by ${safeSite}. If you were not expecting it, you can safely ignore it.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text };
}

export async function sendShareEmail({ recipient, videoTitle, url, expiresAt }) {
  const { subject, html, text } = shareEmailTemplate({
    recipient,
    videoTitle,
    url,
    expiresAt,
    site: await resolveSiteNameForEmail(),
  });
  return sendEmail({ to: recipient, subject, html, text });
}

function expiresLabel(expiresAt) {
  const expires = new Date(expiresAt);
  return Number.isNaN(expires.getTime()) ? "soon" : expires.toUTCString();
}

// One email per recipient listing every link currently shared with them —
// never links meant for anyone else. Used both for a single bulk-share
// action's own links (see pages/api/admin/share-bulk.js) and, when the
// recipient has a bundle, for the recipient's whole live bundle (see
// pages/api/admin/share.js and lib/bundles.js) — in the latter case pass
// bundleUrl so the email leads with one link to the always-current bundle
// page instead of only listing this action's own items.
export function bulkShareEmailTemplate({ recipient, links, bundleUrl, site: injected }) {
  const site = resolveSiteName(injected);
  const count = links.length;
  const plural = count === 1 ? "" : "s";
  const verb = count === 1 ? "has" : "have";

  const subject =
    count === 1
      ? `${site} — a video has been shared with you: ${links[0].videoTitle}`
      : `${site} — ${count} videos have been shared with you`;

  const textLines = [
    `${count} video${plural} on ${site} ${verb} been shared with you.`,
    "",
  ];
  if (bundleUrl) {
    textLines.push(`View everything shared with you in one place: ${bundleUrl}`, "");
  }
  links.forEach((l) => {
    textLines.push(`${l.videoTitle}: ${l.url} (expires ${expiresLabel(l.expiresAt)})`);
  });
  textLines.push(
    "",
    `Each link only works when you sign in as ${recipient}.`,
    "",
    "If you were not expecting this, you can ignore this email."
  );
  const text = textLines.join("\n");

  const safeRecipient = escapeHtml(recipient);
  const safeSite = escapeHtml(site);
  const bundleBanner = bundleUrl
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;background-color:#f0f9ff;border:1px solid #bae6fd;border-radius:8px;">
         <tr>
           <td style="padding:14px 18px;">
             <p style="margin:0 0 8px;color:#0c4a6e;font-size:13px;">
               Everything currently shared with you lives on one page.
             </p>
             <a href="${escapeHtml(bundleUrl)}" style="display:inline-block;padding:8px 18px;color:#ffffff;background-color:#0284c7;border-radius:8px;font-size:13px;font-weight:bold;text-decoration:none;">View all your videos</a>
           </td>
         </tr>
       </table>`
    : "";
  const rows = links
    .map((l) => {
      const safeTitle = escapeHtml(l.videoTitle);
      const safeUrl = escapeHtml(l.url);
      const safeExpires = escapeHtml(expiresLabel(l.expiresAt));
      return `<tr>
                <td style="padding:16px 0;border-top:1px solid #e2e8f0;">
                  <p style="margin:0 0 10px;color:#0f172a;font-size:16px;font-weight:bold;">${safeTitle}</p>
                  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 8px;">
                    <tr>
                      <td style="border-radius:8px;background-color:#0284c7;">
                        <a href="${safeUrl}" style="display:inline-block;padding:10px 22px;color:#ffffff;font-size:14px;font-weight:bold;text-decoration:none;">Watch the video</a>
                      </td>
                    </tr>
                  </table>
                  <p style="margin:0;color:#94a3b8;font-size:12px;line-height:1.6;">
                    Expires ${safeExpires}.<br />
                    <a href="${safeUrl}" style="color:#0284c7;word-break:break-all;">${safeUrl}</a>
                  </p>
                </td>
              </tr>`;
    })
    .join("");

  const html = `<!DOCTYPE html>
<html>
  <body style="margin:0;padding:0;background-color:#f1f5f9;font-family:Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f9;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
            <tr>
              <td style="background-color:#0f172a;padding:20px 32px;">
                <span style="color:#e2e8f0;font-size:16px;font-weight:bold;letter-spacing:0.4px;">${safeSite}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:32px;">
                <p style="margin:0 0 8px;color:#475569;font-size:14px;">${count} video${plural} ${verb} been shared with you.</p>
                ${bundleBanner}
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
                <p style="margin:20px 0 0;color:#64748b;font-size:13px;line-height:1.6;">
                  Each link only works when you sign in as <strong>${safeRecipient}</strong>.
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 32px;background-color:#f8fafc;border-top:1px solid #e2e8f0;">
                <p style="margin:0;color:#94a3b8;font-size:12px;line-height:1.6;">
                  This message was sent automatically by ${safeSite}. If you were not expecting it, you can safely ignore it.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text };
}

export async function sendBulkShareEmail({ recipient, links, bundleUrl }) {
  const { subject, html, text } = bulkShareEmailTemplate({
    recipient,
    links,
    bundleUrl,
    site: await resolveSiteNameForEmail(),
  });
  return sendEmail({ to: recipient, subject, html, text });
}

// Tells an admin that someone has asked for access. Plain and short: the
// action lives in the portal, not in the email — there is no approve-by-link,
// because a link that grants access from an inbox is a link that grants
// access to whoever else reads that inbox.
//
// The requester's note is free text typed by a signed-in stranger. It is
// already clamped and stripped at the source (lib/accessRequests.js), and it
// is HTML-escaped here as well: a value that reaches a template is escaped at
// the template, never on the assumption that some earlier layer did it.
export function accessRequestEmailTemplate({
  requester,
  name,
  message,
  adminUrl,
  site: injected,
}) {
  const site = resolveSiteName(injected);
  const who = name ? `${name} (${requester})` : requester;

  const subject = `${site} — access requested by ${requester}`;

  const text = [
    `${who} has asked for access to ${site}.`,
    "",
    message ? `They wrote: ${message}` : "They did not leave a note.",
    "",
    adminUrl
      ? `Approve or decline on the Viewers tab of the admin panel: ${adminUrl}`
      : "Approve or decline on the Viewers tab of the admin panel.",
  ].join("\n");

  const safeSite = escapeHtml(site);
  const safeWho = escapeHtml(who);
  const safeMessage = message ? escapeHtml(message) : "";
  const noteBlock = safeMessage
    ? `<p style="margin:0 0 6px;color:#475569;font-size:14px;">They wrote:</p>
       <p style="margin:0 0 24px;padding:12px 14px;background-color:#f8fafc;border-left:3px solid #cbd5e1;border-radius:4px;color:#0f172a;font-size:14px;line-height:1.6;white-space:pre-wrap;">${safeMessage}</p>`
    : `<p style="margin:0 0 24px;color:#94a3b8;font-size:14px;">They did not leave a note.</p>`;
  const button = adminUrl
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 8px;">
         <tr>
           <td style="border-radius:8px;background-color:#0284c7;">
             <a href="${escapeHtml(adminUrl)}" style="display:inline-block;padding:12px 28px;color:#ffffff;font-size:15px;font-weight:bold;text-decoration:none;">Open the admin panel</a>
           </td>
         </tr>
       </table>`
    : `<p style="margin:0;color:#64748b;font-size:13px;">Approve or decline on the Viewers tab of the admin panel.</p>`;

  const html = `<!DOCTYPE html>
<html>
  <body style="margin:0;padding:0;background-color:#f1f5f9;font-family:Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f9;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
            <tr>
              <td style="background-color:#0f172a;padding:20px 32px;">
                <span style="color:#e2e8f0;font-size:16px;font-weight:bold;letter-spacing:0.4px;">${safeSite}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:32px;">
                <p style="margin:0 0 8px;color:#475569;font-size:14px;">Someone has asked for access.</p>
                <h1 style="margin:0 0 24px;color:#0f172a;font-size:20px;line-height:1.3;">${safeWho}</h1>
                ${noteBlock}
                ${button}
              </td>
            </tr>
            <tr>
              <td style="padding:16px 32px;background-color:#f8fafc;border-top:1px solid #e2e8f0;">
                <p style="margin:0;color:#94a3b8;font-size:12px;line-height:1.6;">
                  You are receiving this because you manage people on ${safeSite}.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text };
}

export async function sendAccessRequestEmail({ to, requester, name, message, adminUrl }) {
  const { subject, html, text } = accessRequestEmailTemplate({
    requester,
    name,
    message,
    adminUrl,
    site: await resolveSiteNameForEmail(),
  });
  return sendEmail({ to, subject, html, text });
}
