import Head from "next/head";
import AppShell from "./AppShell";
import { pageTitle } from "../lib/siteName";

// The page frame the feature pages use, in this repo's own shell. Takes the
// props lib/portal.js pageViewer() returns.
export default function PortalShell({ user, isAdmin, siteName, title, children }) {
  return (
    <AppShell user={user} admin={isAdmin} canNotify siteName={siteName}>
      <Head>
        <title>{pageTitle(title, siteName)}</title>
      </Head>
      <h1 className="pt-page-title">{title}</h1>
      {children}
    </AppShell>
  );
}
