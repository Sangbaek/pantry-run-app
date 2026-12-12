// Start-up: pages by address, the sync button, and offline support.
import { cardPage } from "./card.js";
import { itemPage, newPage, planPage, storesPage, syncNow, syncPage, tablePage } from "./pages.js";
import { onChange, state, unsynced } from "./state.js";
import { toast } from "./ui.js";

const PAGES = { "": cardPage, card: cardPage, new: newPage, table: tablePage, item: itemPage, plan: planPage, stores: storesPage, sync: syncPage };
const main = document.querySelector("main");
const syncButton = document.getElementById("sync");
let shown = null;

function show() {
  const [name = "", id] = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  main.replaceChildren((PAGES[name] || cardPage)(id));
  for (const a of document.querySelectorAll("nav a")) {
    const here = a.hash.slice(2) === (name === "card" || name === "item" ? "" : name);
    if (here) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }
  if (shown !== location.hash) window.scrollTo(0, 0);
  shown = location.hash;
  status();
}

function status() {
  syncButton.textContent = !state.sync ? "Connect" : unsynced() ? "Sync •" : "Sync";
  syncButton.title = !state.sync ? "Connect your data" : unsynced() ? "This device has changes to upload" : "Everything is uploaded";
  document.getElementById("sample").hidden = !state.sample;
}

syncButton.addEventListener("click", async () => {
  if (!state.sync) { location.hash = "#/sync"; return; }
  syncButton.disabled = true;
  await syncNow();
  syncButton.disabled = false;
  status();
});

window.addEventListener("hashchange", show);
// A card may hold edits you haven't saved, so don't redraw it. Saving keeps what arrived.
onChange((replaced) => {
  const card = main.querySelector(".item-card");
  if (replaced && !(card && card.dataset.edited)) show(); else status();
});
main.addEventListener("input", (e) => { const c = e.target.closest(".item-card"); if (c) c.dataset.edited = "1"; });
main.addEventListener("click", (e) => { const c = e.target.closest(".item-card button[aria-pressed]")?.closest(".item-card"); if (c) c.dataset.edited = "1"; });
window.addEventListener("unhandledrejection", (e) => toast(e.reason?.message || "Something went wrong.", true));
window.addEventListener("error", (e) => toast(e.message || "Something went wrong.", true));
show();

navigator.storage?.persist?.(); // ask the browser not to clear our data
if ("serviceWorker" in navigator && location.hostname !== "localhost") navigator.serviceWorker.register("sw.js");
