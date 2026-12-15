// First page: one item at a time.
import { addedToday, cheer, milestone } from "./cheer.js";
import { addItem, latestPrice, patch, setLink, setPrice } from "./model.js";
import { parseNote } from "./notes.js";
import { itemEntries, save, state, storeList } from "./state.js";
import { h, options, toast, valid } from "./ui.js";
import { rate, rateLabel, UNITS } from "./units.js";

export const COST_WORDS = { 1: "cheap", 2: "fair", 3: "expensive" };
export const SCORE_WORDS = { 1: "avoid", 2: "meh", 3: "manageable", 4: "good", 5: "best" };
/** "seems cheap", or "probably cheap" for a guess. */
export const costText = (cost, guess) => `${guess ? "probably" : "seems"} ${COST_WORDS[cost]}`;
const URGENCY = ["None", "Low", "Soon", "Now"];
const PLACE = "place"; // "Another place…" in the special trip list

const isDone = (item) => Object.keys(item.prices).length > 0 ||
  Object.values(item.links).some((l) => l.score || l.cost);

const doneCount = () => itemEntries().filter(([, it]) => isDone(it)).length;

export function unitSelect(props) {
  const groups = {};
  for (const [unit, [family]] of Object.entries(UNITS)) (groups[family] ??= []).push(unit);
  return h("select", props, Object.entries(groups).map(([family, units]) =>
    h("optgroup", { label: family[0].toUpperCase() + family.slice(1) }, units.map((u) => h("option", { value: u }, u)))));
}

// Kept between visits to this page, so Back still works.
const trail = [];

/** Next item that isn't filled in, after this one and wrapping round; else simply the next. */
function nextId(id) {
  const all = itemEntries();
  const i = all.findIndex(([key]) => key === id);
  const rest = [...all.slice(i + 1), ...all.slice(0, Math.max(i, 0))];
  return (rest.find(([, it]) => !isDone(it)) || rest[0] || [id])[0];
}
export const goToCard = (id) => { location.hash = `#/card/${encodeURIComponent(id)}`; };

function findBox() {
  const input = h("input", { list: "names", placeholder: "Find or add an item…", autocomplete: "off", "aria-label": "Find or add an item" });
  return h("form", {
    class: "find",
    onSubmit: (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name) return;
      const q = name.toLowerCase();
      const all = itemEntries();
      const exact = all.find(([, it]) => it.name.toLowerCase() === q);
      if (exact) return open(exact[0]);
      const near = all.filter(([, it]) => it.name.toLowerCase().includes(q)).slice(0, 5).map(([, it]) => it.name);
      if (near.length && !confirm(`"${name}" isn't in your items. Add it as new?\n\nSimilar: ${near.join(", ")}`)) return;
      const id = addItem(state.data, name);
      save();
      open(id);
    },
  }, input, h("datalist", { id: "names" }, itemEntries().map(([, it]) => h("option", { value: it.name }))), h("button", {}, "Go"));

  function open(id) {
    input.value = "";
    goToCard(id);
  }
}

export function cardPage(id) {
  const page = h("div", { class: "one" }, findBox());
  id = id && state.data.items[id] ? id : (itemEntries().find(([, it]) => !isDone(it)) || itemEntries()[0] || [])[0];
  if (!id) {
    page.append(h("p", { class: "card" }, "No items yet. Type one above to start."));
    return page;
  }
  const all = itemEntries();
  const done = doneCount(), added = addedToday();
  page.append(card(id), h("div", { class: "progress" },
    h("progress", { max: all.length, value: done, "aria-label": "Items filled in" }),
    h("p", { class: "muted center" }, `${done} of ${all.length} items filled in${added ? ` · ${added} detail${added === 1 ? "" : "s"} added today` : ""}`)));
  return page;
}

function card(id) {
  const item = structuredClone(state.data.items[id]); // as it was when the card opened
  const stores = storeList();
  const manual = { scores: {}, costs: {}, guesses: {}, open: new Set(item.trip_store ? [item.trip_store] : []), trip: undefined, urgency: item.urgency };
  let read = { scores: {}, costs: {}, guesses: {}, trip: null };
  let noteTimer = null;

  // Your taps win over the note, and the note wins over what was saved.
  const scoreOf = (sid) => (manual.scores[sid] !== undefined ? manual.scores[sid] : read.scores[sid] ?? item.links[sid]?.score ?? null);
  const costOf = (sid) => (manual.costs[sid] !== undefined ? manual.costs[sid] : read.costs[sid] ?? item.links[sid]?.cost ?? null);
  const guessOf = (sid) => costOf(sid) !== null && (manual.guesses[sid]
    ?? (read.costs[sid] ? !!read.guesses[sid] : !!item.links[sid]?.cost_guess));
  const isSelected = (sid) => manual.open.has(sid) || scoreOf(sid) !== null || costOf(sid) !== null;
  /** The store worth a special trip, or null. Taking a store off the card takes this away too. */
  const choice = () => (manual.trip !== undefined ? manual.trip : read.trip ?? item.trip_store ?? (item.trip_place ? PLACE : null));
  const tripOf = () => {
    const sid = choice();
    return sid && sid !== PLACE && isSelected(sid) ? sid : null;
  };
  /** A place that isn't one of your stores, such as a bakery you only go to for one thing. */
  const placeOf = () => (choice() === PLACE ? place.value.trim() || null : null);

  const button = (text, act, label) => {
    const props = { type: "button", "aria-pressed": false, onClick: () => { act(); render(); } };
    if (label) props["aria-label"] = label;
    return h("button", props, String(text));
  };
  const press = (seg, index) => [...seg.children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === index)));

  function makeChip(s) {
    const price = latestPrice(item, s.id);
    const b = button(s.name + (price ? ` · $${price.price.toFixed(2)}` : ""), () => {
      if (isSelected(s.id)) {
        manual.open.delete(s.id);
        manual.scores[s.id] = manual.costs[s.id] = null;
      } else {
        manual.open.add(s.id);
        manual.scores[s.id] = 3;
        rowList.prepend(rows[s.id].el); // the store you just picked goes on top, so there is no scrolling
      }
    });
    const carries = item.links[s.id]?.carries;
    if (carries === false) { b.classList.add("unsold"); b.title = "Marked as not sold here"; }
    if (carries === true) { b.classList.add("sold"); b.title = "Sold here"; }
    return b;
  }

  function makeRow(s) {
    const last = latestPrice(item, s.id);
    const other = Object.values(item.prices).find((p) => p.unit)?.unit;
    const r = {
      last,
      word: h("small", { class: "muted word" }),
      quality: h("div", { class: "seg", role: "group", "aria-label": `${s.name}: quality` },
        [1, 2, 3, 4, 5].map((n) => button(n, () => { manual.scores[s.id] = n; }, `${s.name}: ${n}, ${SCORE_WORDS[n]}`))),
      cost: h("div", { class: "seg cost", role: "group", "aria-label": `${s.name}: how the price seems` },
        [1, 2, 3].map((n) => button(COST_WORDS[n], () => {
          manual.open.add(s.id); // clearing the last opinion shouldn't close the row
          manual.costs[s.id] = costOf(s.id) === n ? null : n;
        }))),
      guess: h("input", { type: "checkbox", "aria-label": `${s.name}: the cost is just a guess`, onInput: (e) => { manual.guesses[s.id] = e.target.checked; } }),
      price: h("input", { class: "p", type: "number", inputmode: "decimal", min: "0", step: "0.01", placeholder: "price", "aria-label": `${s.name}: price in dollars`, value: last?.price }),
      size: h("input", { class: "n", type: "number", inputmode: "decimal", min: "0.001", step: "any", "aria-label": `${s.name}: amount`, value: last?.size ?? 1 }),
      unit: unitSelect({ "aria-label": `${s.name}: unit`, value: last?.unit || item.default_unit || other || "lb" }),
      rate: h("small", { class: "muted rate" }),
    };
    r.guessLabel = h("label", { class: "check" }, r.guess, " Just a guess");
    r.el = h("div", { class: "store-row", onInput: render },
      h("b", {}, s.name),
      h("div", { class: "scales" }, h("div", { class: "rated" }, r.quality, r.word), h("div", { class: "costs" }, r.cost, r.guessLabel)),
      h("div", { class: "entry" }, "$", r.price, " for ", r.size, r.unit), r.rate);
    return r;
  }

  const typed = (r) => (r.price.value === "" ? null
    : { price: Number(r.price.value), size: Number(r.size.value || 1), unit: r.unit.value });

  function describePrice(r, open) {
    const p = typed(r), mine = rate(p);
    if (!p) return r.last ? "The last price stays recorded. You can delete it in Details." : "";
    if (!mine) {
      return UNITS[p.unit]?.[0] === "package"
        ? `A ${p.unit} can be any size, so this can't be compared. If you know the weight or count, enter that instead.` : "";
    }
    const peers = open.map((s) => ({ s, rate: rate(typed(rows[s.id])) })).filter((x) => x.rate?.family === mine.family);
    const low = peers.reduce((a, b) => (b.rate.value < a.rate.value ? b : a));
    const pct = low.rate.value > 0 ? Math.round((mine.value / low.rate.value - 1) * 100) : 0;
    return rateLabel(p) + (peers.length < 2 ? "" : pct > 0 ? ` · ${pct}% more than ${low.s.name}` : " · lowest price");
  }

  function render() {
    press(urgency, manual.urgency);
    const open = stores.filter((s) => isSelected(s.id));
    for (const s of stores) {
      const r = rows[s.id], on = open.includes(s);
      chips[s.id].setAttribute("aria-pressed", String(on));
      r.el.hidden = !on;
      if (!on) continue;
      press(r.quality, (scoreOf(s.id) ?? 0) - 1);
      press(r.cost, (costOf(s.id) ?? 0) - 1);
      r.cost.classList.toggle("guess", guessOf(s.id));
      r.guess.checked = guessOf(s.id);
      // With an exact price there is nothing to guess.
      r.guessLabel.hidden = costOf(s.id) === null || (typed(r) !== null && !guessOf(s.id));
      r.word.textContent = SCORE_WORDS[scoreOf(s.id)] || "";
      r.rate.textContent = describePrice(r, open);
    }
    trip.replaceChildren(...options([["", "None"], ...open.map((s) => [s.id, s.name]), [PLACE, "Another place…"]]));
    trip.value = choice() === PLACE ? PLACE : tripOf() ?? "";
    place.hidden = trip.value !== PLACE;
  }

  function readNote() {
    clearTimeout(noteTimer);
    noteTimer = null;
    read = parseNote(note.value, stores);
    const parts = stores.filter((s) => read.scores[s.id] || read.costs[s.id]).map((s) => {
      const score = read.scores[s.id], cost = read.costs[s.id];
      return `${s.name} ${[score && `${score} (${SCORE_WORDS[score]})`, cost && costText(cost, read.guesses[s.id])].filter(Boolean).join(", ")}`;
    });
    if (read.trip !== null) {
      const s = stores.find((x) => x.id === read.trip);
      parts.push(s ? `special trip to ${s.name}` : "no special trip");
    }
    readout.textContent = parts.length ? `Read as: ${parts.join(" · ")}`
      : note.value.trim() ? "No store and opinion found. This will be kept as a plain note." : "";
    render();
  }

  function submit(e) {
    e.preventDefault();
    const open = stores.filter((s) => isSelected(s.id));
    if (!valid(...open.flatMap((s) => [rows[s.id].price, rows[s.id].size]))) return;
    if (noteTimer) readNote();
    const live = state.data.items[id];
    if (!live) return toast("This item was deleted on another device.", true);

    // Only what changed on this card, so a sync that arrived meanwhile isn't undone.
    const now = { urgency: manual.urgency, want_now: want.checked, trip_store: tripOf(), trip_place: placeOf(), notes: note.value.trim() };
    const was = { urgency: item.urgency, want_now: !!item.want_now, trip_store: item.trip_store ?? null, trip_place: item.trip_place ?? null, notes: item.notes || "" };
    const fields = Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== was[k]));
    const doneBefore = doneCount();
    const facts = { prices: 0, ratings: 0, costs: 0, trips: fields.trip_store || fields.trip_place ? 1 : 0, notes: fields.notes ? 1 : 0 }; // only what's new, not what's cleared
    if (Object.keys(fields).length) patch(live, fields);
    for (const s of stores) {
      const link = {};
      if (scoreOf(s.id) !== (item.links[s.id]?.score ?? null)) link.score = scoreOf(s.id);
      if (costOf(s.id) !== (item.links[s.id]?.cost ?? null)) link.cost = costOf(s.id);
      if (guessOf(s.id) !== !!item.links[s.id]?.cost_guess) link.cost_guess = guessOf(s.id);
      if (link.score) facts.ratings++;
      if (link.cost || (costOf(s.id) && link.cost_guess === false)) facts.costs++; // confirming a guess counts too
      if (Object.keys(link).length) setLink(live, s.id, { carries: true, ...link });
      const p = isSelected(s.id) ? typed(rows[s.id]) : null, last = rows[s.id].last;
      if (p && !(last && p.price === last.price && p.size === last.size && p.unit === last.unit)) {
        setPrice(live, s.id, p);
        facts.prices++;
      }
    }
    save();
    const reached = milestone(doneBefore, doneCount(), itemEntries().length);
    if (!cheer(e.submitter ?? e.target, live.name, facts, reached)) toast(`Saved ${live.name}`);
    leave(nextId(id));
  }

  function leave(to) {
    trail.push(id);
    if (to === id) window.dispatchEvent(new HashChangeEvent("hashchange")); // the only item: just redraw
    else goToCard(to);
  }

  const want = h("input", { type: "checkbox", checked: !!item.want_now });
  const trip = h("select", { id: "trip", onChange: () => {
    manual.trip = trip.value || null;
    render();
    if (trip.value === PLACE) place.focus();
  } });
  const place = h("input", { id: "trip-place", value: item.trip_place, placeholder: "Name of the place", autocomplete: "off", "aria-label": "Special trip: name of the place" });
  const note = h("textarea", {
    id: "note", rows: 3, value: item.notes,
    placeholder: stores.length > 1 ? `${stores[1].name} is pricey but worth a special trip. ${stores[0].name} is manageable.` : "",
    onInput: () => { clearTimeout(noteTimer); noteTimer = setTimeout(readNote, 300); },
  });
  const readout = h("p", { id: "readout", class: "muted", "aria-live": "polite" });
  const urgency = h("div", { class: "seg", role: "group", "aria-labelledby": "q-urgency" },
    URGENCY.map((word, n) => button(word, () => { manual.urgency = n; })));
  const chips = Object.fromEntries(stores.map((s) => [s.id, makeChip(s)]));
  const rows = Object.fromEntries(stores.map((s) => [s.id, makeRow(s)]));
  const rowList = h("div", {}, Object.values(rows).map((r) => r.el));
  render();

  // At the top, so a long list of stores never means scrolling to save.
  return h("form", { class: "card item-card", novalidate: true, onSubmit: submit },
    h("div", { class: "actions" },
      h("button", { type: "button", class: "link", disabled: !trail.length, onClick: () => goToCard(trail.pop()) }, "← Back"),
      h("a", { href: `#/item/${encodeURIComponent(id)}` }, "Details"),
      h("button", { type: "button", class: "link skip", onClick: () => leave(nextId(id)) }, "Skip"),
      h("button", {}, "Save & next")),
    h("header", {},
      h("div", {}, h("h1", {}, item.name), h("small", { class: "muted" }, item.category)),
      h("label", { class: "check" }, want, " On my list")),
    h("label", { class: "q", for: "note" }, "What do you think?"), note, readout,
    h("div", { class: "q", id: "q-stores" }, "Which stores are good for this?"),
    h("div", { class: "chips", role: "group", "aria-labelledby": "q-stores" }, Object.values(chips)),
    stores.length ? null : h("p", {}, h("a", { href: "#/stores" }, "Add your stores first")),
    rowList,
    h("div", { class: "pair" },
      h("div", {}, h("div", { class: "q", id: "q-urgency" }, "Urgency"), urgency),
      h("div", { class: "trip" }, h("label", { class: "q", for: "trip" }, "Special trip"), trip, place)));
}
