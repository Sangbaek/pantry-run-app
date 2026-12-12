// What this device remembers (in localStorage), and syncing it with a private GitHub repository.
import { equal, merge } from "./merge.js";
import { checkData, emptyData } from "./model.js";
import { sampleData } from "./sample.js";

const KEY = "pantry-run";
const FILE = "pantry.json";
const API = "https://api.github.com";

// data: the groceries. base: data as of the last sync. sample: still showing made-up data.
// sync: { repo, token, device, at } once connected.
// added: { date, count } of details added today; only for encouragement, never synced.
function load() {
  const saved = localStorage.getItem(KEY);
  if (saved) return JSON.parse(saved);
  return { data: sampleData(), base: null, sample: true, sync: null };
}
export const state = load();

const listeners = [];
/** fn(replaced): replaced is true when data came from elsewhere, so the page must redraw. */
export const onChange = (fn) => listeners.push(fn);
const notify = (replaced) => listeners.forEach((fn) => fn(replaced));

export function save(replaced = false) {
  localStorage.setItem(KEY, JSON.stringify(state));
  notify(replaced);
}
// Another tab on this device changed something.
window.addEventListener("storage", (e) => {
  if (e.key !== KEY) return;
  Object.assign(state, load());
  notify(true);
});

const ordered = (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name);
export const storeList = (all = false) => Object.entries(state.data.stores)
  .map(([id, s]) => ({ ...s, id })).filter((s) => all || s.active).sort(ordered);
/** Live records, so changes made to them are kept. */
export const itemEntries = () => Object.entries(state.data.items).sort(([, a], [, b]) =>
  !!b.want_now - !!a.want_now || b.urgency - a.urgency || a.name.localeCompare(b.name));
export const unsynced = () => !!state.sync && !equal(state.data, state.base);

export function startEmpty() {
  Object.assign(state, { data: emptyData(), base: null, sample: false });
  save(true);
}

export function restore(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error("That isn't a Pantry Run data file."); }
  Object.assign(state, { data: checkData(data), sample: false });
  save(true);
}

/** Sorted keys and one value per line, so each commit shows exactly what changed. */
export function serialize(data) {
  const sort = (v) => v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sort(v[k])])) : v;
  return JSON.stringify(sort(data), null, 1) + "\n";
}

// ---------- GitHub ----------

const toBase64 = (text) => {
  let bin = "";
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin);
};
const fromBase64 = (b64) => new TextDecoder().decode(
  Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

async function github(path, { method = "GET", body, allow = [] } = {}) {
  let res;
  try {
    res = await fetch(`${API}/repos/${state.sync.repo}${path}`, {
      method,
      cache: "no-store",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${state.sync.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new Error("Couldn't reach GitHub. Your changes are safe on this device; try again later.");
  }
  if (res.ok || allow.includes(res.status)) return { status: res.status, json: await res.json().catch(() => null) };
  if (res.status === 401) throw new Error("GitHub didn't accept the token. It may have expired; create a new one.");
  if (res.status === 403) throw new Error("The token isn't allowed to do this. It needs Contents: Read and write.");
  if (res.status === 404) throw new Error("Repository not found. Check its name, and that the token has access to it.");
  throw new Error(`GitHub returned an error (${res.status}). Try again later.`);
}

async function readRemote() {
  const { status, json } = await github(`/contents/${FILE}`, { allow: [404] });
  if (status === 404) return null; // the repository is there, but has no data yet
  if (json.encoding !== "base64") throw new Error("The data file has grown too large to sync this way.");
  let data;
  try { data = JSON.parse(fromBase64(json.content)); } catch { throw new Error(`${FILE} in the repository is damaged. Nothing was changed.`); }
  return { sha: json.sha, data: checkData(data) };
}

let running = null;
/** Pull, merge, push. Resolves to { pulled, pushed }. */
export function sync() {
  running ??= syncOnce().finally(() => { running = null; });
  return running;
}

async function syncOnce() {
  const repo = await github("");
  if (!repo.json.private) throw new Error("That repository is public, so anyone could read your data. Make it private first.");

  for (let attempt = 0; attempt < 4; attempt++) {
    const remote = await readRemote();
    const before = structuredClone(state.data);
    const mine = state.sample ? emptyData() : before; // sample data is never uploaded
    // A missing file isn't a request to delete everything: push what we have.
    const theirs = remote ? remote.data : state.base ?? emptyData();
    const merged = merge(state.base ?? {}, mine, theirs);

    const pushed = !remote || !equal(merged, theirs);
    if (pushed) {
      const ids = new Set([...Object.keys(merged.items), ...Object.keys(theirs.items)]);
      const n = [...ids].filter((id) => !equal(merged.items[id], theirs.items[id])).length;
      const put = await github(`/contents/${FILE}`, {
        method: "PUT",
        allow: [409, 422], // another device pushed in the meantime
        body: {
          message: `Sync from ${state.sync.device}` + (n ? `: ${n} item${n === 1 ? "" : "s"} changed` : ""),
          content: toBase64(serialize(merged)),
          sha: remote?.sha,
        },
      });
      if (put.status === 409 || put.status === 422) continue;
    }
    // Keep anything edited on this device while the sync was running.
    state.data = state.sample ? merged : structuredClone(merge(before, state.data, merged));
    state.base = structuredClone(merged);
    state.sample = false;
    state.sync.at = new Date().toISOString();
    const pulled = !equal(merged, before);
    save(pulled);
    return { pulled, pushed };
  }
  throw new Error("Another device keeps syncing at the same time. Try again in a moment.");
}

/** "name/repo", from that or a pasted GitHub address. */
export function repoName(text) {
  const name = text.trim().replace(/^(?:https:\/\/github\.com\/|git@github\.com:)/, "").replace(/(?:\.git)?\/?$/, "");
  if (!/^[\w-]+\/[\w.-]+$/.test(name)) throw new Error("Enter the repository as your-name/repository.");
  return name;
}

export async function connect(repo, token, device) {
  state.sync = { repo: repoName(repo), token: token.trim(), device: device.trim() || "my device", at: null };
  try {
    return await sync();
  } catch (e) {
    state.sync = null;
    throw e;
  }
}

export function disconnect() {
  state.sync = null;
  state.base = null;
  save();
}
