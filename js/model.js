// The shape of the data file, and every change made to it.
//
// { version: 1,
//   stores: { id: { name, aliases, kind, free_delivery_min, sort_order, active, notes, updated_at } },
//   items:  { id: { name, category, urgency, want_now, trip_store, trip_place, default_unit, shelf_life_days, notes,
//                   links:  { storeId: { carries, score, cost, cost_guess, note } },
//                   prices: { id: { store, price, size, unit, on_sale, date, at, source, note } },
//                   updated_at } } }
//
// cost is how the price seems (1 cheap, 2 fair, 3 expensive); cost_guess is true when
// that is only a guess, not something seen in the store.
// trip_store is the one store worth a special trip for this item, if any; trip_place is
// instead a place that isn't one of your stores, such as a bakery for just this one thing.
// Blank values are left out rather than stored as null.

export const emptyData = () => ({ version: 1, stores: {}, items: {} });
export const newId = () => crypto.randomUUID().slice(0, 8);

export function today() {
  const d = new Date(); // local date, not UTC
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Check data from a file or a repository before trusting it. Throws with a readable message. */
export function checkData(data) {
  const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  if (!isObject(data) || !isObject(data.stores) || !isObject(data.items)) throw new Error("That isn't a Pantry Run data file.");
  if (data.version !== 1) throw new Error("This data was saved by a newer version of the app. Reload the page and try again.");
  for (const item of Object.values(data.items)) {
    if (!isObject(item) || typeof item.name !== "string") throw new Error("The data file has a damaged item.");
    item.links ??= {};
    item.prices ??= {};
    item.urgency ??= 0;
  }
  for (const s of Object.values(data.stores)) {
    if (!isObject(s) || typeof s.name !== "string") throw new Error("The data file has a damaged store.");
  }
  return data;
}

/** Set fields on a record; null, undefined and "" remove them. */
export function patch(record, fields) {
  for (const [k, v] of Object.entries(fields)) {
    if (v === null || v === undefined || v === "") delete record[k];
    else record[k] = v;
  }
  record.updated_at = new Date().toISOString();
}

export function addItem(data, name, fields = {}) {
  const id = newId();
  data.items[id] = { name, urgency: 1, want_now: true, links: {}, prices: {} };
  patch(data.items[id], fields);
  return id;
}

export function addStore(data, name, kind) {
  const order = Math.max(-1, ...Object.values(data.stores).map((s) => s.sort_order ?? 0)) + 1;
  const id = newId();
  data.stores[id] = { name, kind, sort_order: order, active: true };
  patch(data.stores[id], {});
  return id;
}

export function setLink(item, storeId, fields) {
  const link = { ...item.links[storeId], ...fields };
  if (link.carries !== true) { // can't rate, or make a trip for, what isn't sold there
    link.score = link.cost = null;
    if (item.trip_store === storeId) delete item.trip_store;
  }
  if (!link.cost || !link.cost_guess) link.cost_guess = null;
  for (const k of Object.keys(link)) if (link[k] === null || link[k] === undefined || link[k] === "") delete link[k];
  item.links[storeId] = link;
  patch(item, {});
}

export function latestPrice(item, storeId) {
  let best = null;
  for (const [id, p] of Object.entries(item.prices)) {
    if (p.store !== storeId) continue;
    if (!best || p.date > best.date || (p.date === best.date && (p.at || "") > (best.at || ""))) best = { id, ...p };
  }
  return best;
}

/** Record a price. Seeing a price there means the store carries it. */
export function addPrice(item, storeId, fields) {
  const p = { store: storeId, date: today(), at: new Date().toISOString(), source: "manual", ...fields };
  for (const k of Object.keys(p)) if (p[k] === null || p[k] === undefined || p[k] === "" || p[k] === false) delete p[k];
  item.prices[newId()] = p;
  setLink(item, storeId, { carries: true });
}

/** Like addPrice, but changing a price typed in earlier today corrects it instead. */
export function setPrice(item, storeId, fields) {
  const last = latestPrice(item, storeId);
  if (last && last.date === today() && last.source === "manual" && !last.on_sale && !last.note) {
    delete item.prices[last.id];
  }
  addPrice(item, storeId, fields);
}
