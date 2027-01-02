import { deleteFeedToken } from "./feedTokens";
import { clearRolesForEmail } from "./roles";
import { removeViewer } from "./store";

// Ends one person's access: the viewer list, and everything that could let
// them back in. What was RECORDED about them is deleted before this is called
// (lib/viewerData.js), so a failure there leaves them listed to try again.
export async function endAccess(email) {
  await removeViewer(email);
  // A role grants library access on its own (anyone holding a capability is
  // implicitly approved), so removing someone has to clear their assignments
  // too — otherwise "remove" would leave a way back in.
  await clearRolesForEmail(email);
  // Best-effort: their feed would deny on its next poll regardless, because
  // entitlement is re-resolved per fetch (lib/feedAccess.js). Deleting the
  // token anyway keeps that fact obvious rather than leaving a live-looking
  // row behind for someone to later "optimize" the feed by trusting.
  await deleteFeedToken(email).catch(() => {});
}
