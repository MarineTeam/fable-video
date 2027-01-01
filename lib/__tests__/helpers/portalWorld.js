// How THIS portal stores the people and groups the shared feature tests need.
// The tests in features.redis.test.js are the same file in each portal; this is
// the part that differs. Here a person's groups are tags, held by name.
export const PREFIX = "fablevideo:";
// A group's id here is its name in small letters.
export const YOUTH = "youth";
export const DECK = "deck";
export const EVERYTHING = [
  "analytics.read", "audit.read", "broadcast.send", "comments.manage", "groups.manage",
  "roles.manage", "settings.manage", "shares.manage", "shares.read", "videos.manage",
  "videos.read", "videos.upload", "viewers.manage", "viewers.read",
];
export const MODERATE = ["comments.manage"];

const names = {};

export async function addGroup(call, id, name, videoIds) {
  names[id] = name;
  await call(
    "HSET",
    `${PREFIX}groups`,
    id,
    JSON.stringify({ name, restricted: true, videoIds, collectionIds: [] })
  );
}
export async function addViewer(call, email, groupIds) {
  const tags = groupIds.map((id) => names[id]);
  await call("HSET", `${PREFIX}viewers`, email, JSON.stringify({ addedAt: "2026-01-01", tags }));
}
export async function addStaff(call, email, capabilities, scope = null) {
  const id = `role-${email.split("@")[0]}`;
  await call("HSET", `${PREFIX}roles`, id, JSON.stringify({ id, name: id, capabilities }));
  await call("HSET", `${PREFIX}user:roles`, email, JSON.stringify([id]));
  if (scope) await call("HSET", `${PREFIX}user:scope`, email, JSON.stringify(scope));
}
// Env that turns on what the tests rely on.
export const ENV = {};
