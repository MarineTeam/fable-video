import { Auth0Client } from "@auth0/nextjs-auth0/server";
import { isEnvAdmin } from "./auth";
import { withKidMode } from "./features/kidMode";

// Reads AUTH0_DOMAIN, AUTH0_CLIENT_ID, AUTH0_CLIENT_SECRET, AUTH0_SECRET and
// APP_BASE_URL from the environment. Auth routes are mounted by proxy.js at
// /auth/login, /auth/logout, /auth/callback, /auth/profile.
// Given to the rest of the portal wrapped, so that a browser a parent has
// handed to a child is signed in to nobody (lib/features/kidMode.js).
export const auth0 = withKidMode(new Auth0Client(), isEnvAdmin);
