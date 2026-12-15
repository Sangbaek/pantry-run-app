// Keeps a copy of the app on the device so it opens with no signal.
// Change VERSION with every release; that is what makes devices fetch the new files.
const VERSION = "10";
const PREFIX = "pantry-run-app-"; // other sites on the same github.io address share this storage
const FILES = [
  "./", "app.css", "icon.svg", "icon-180.png", "manifest.webmanifest",
  ...["app", "card", "cheer", "merge", "model", "notes", "pages", "planner", "sample", "state", "ui", "units"].map((n) => `js/${n}.js`),
];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(PREFIX + VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== PREFIX + VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// App files only. Requests to GitHub's API never pass through here.
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(PREFIX + VERSION).then((c) => c.match(e.request, { ignoreSearch: true })).then((hit) => hit || fetch(e.request)));
});
