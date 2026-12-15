// Every page except the item card. Each function returns a fresh element.
import { COST_WORDS, costText, goToCard, SCORE_WORDS, unitSelect } from "./card.js";
import { cheer } from "./cheer.js";
import { addItem, addPrice, addStore, latestPrice, patch, setLink, today } from "./model.js";
import { buildPlan } from "./planner.js";
import { connect, disconnect, itemEntries, restore, save, serialize, startEmpty, state, storeList, sync, unsynced } from "./state.js";
import { h, numberOrNull, options, toast, valid } from "./ui.js";
import { priceLabel, rateLabel } from "./units.js";

const cardLink = (id, name) => h("a", { href: `#/card/${encodeURIComponent(id)}` }, name);
const field = (label, input, cls) => h("label", { class: cls }, label, input);
const redraw = () => window.dispatchEvent(new HashChangeEvent("hashchange"));

const categoryList = (id) => h("datalist", { id },
  [...new Set(itemEntries().map(([, it]) => it.category).filter(Boolean))].sort().map((c) => h("option", { value: c })));

// ---------- New card ----------

export function newPage() {
  const entries = itemEntries();
  const named = (q) => entries.find(([, it]) => it.name.toLowerCase() === q);
  const name = h("input", { id: "new-name", autocomplete: "off", required: true, onInput: look });
  const category = h("input", { id: "new-category", list: "new-cats", autocomplete: "off", placeholder: "Optional" });
  const want = h("input", { type: "checkbox", checked: true });
  const similar = h("p", { class: "similar muted", "aria-live": "polite" });
  const create = h("button", {}, "Create card");

  // Point out cards you may already have, so you don't end up with two.
  function look() {
    const q = name.value.trim().toLowerCase();
    const same = named(q);
    const near = same ? [same] : q.length < 2 ? [] : entries.filter(([, it]) => it.name.toLowerCase().includes(q)).slice(0, 5);
    similar.replaceChildren(...(near.length ? [same ? "You already have this card: " : "You already have: ",
      ...near.flatMap(([id, it], i) => [i ? ", " : "", cardLink(id, it.name)])] : []));
    create.disabled = !!same;
  }

  return h("div", { class: "one" }, h("form", { class: "card item-card new-card", onSubmit: (e) => {
    e.preventDefault();
    const value = name.value.trim();
    if (!value || named(value.toLowerCase())) return;
    const id = addItem(state.data, value, { category: category.value.trim(), want_now: want.checked });
    save();
    cheer(create, value, { cards: 1 });
    goToCard(id);
  } },
  h("h1", {}, "New card"),
  h("label", { class: "q", for: "new-name" }, "What is it?"), name, similar,
  h("label", { class: "q", for: "new-category" }, "Category"), category, categoryList("new-cats"),
  h("label", { class: "check" }, want, " On my list"),
  create, h("p", { class: "muted" }, "Next, you'll add stores, quality and prices.")));
}

// ---------- Table ----------

const CYCLE = ["unknown", "yes", "avoid", "no"];
const MARKS = { unknown: "·", yes: "✓", avoid: "⛔", no: "✗" };
const CELL_LINK = { unknown: { carries: null }, yes: { carries: true, score: null }, avoid: { carries: true, score: 1 }, no: { carries: false } };
const cellState = (l) => (l?.carries === false ? "no" : !l?.carries ? "unknown" : l.score === 1 ? "avoid" : "yes");

export function tablePage() {
  const stores = storeList();
  const entries = itemEntries();
  const search = h("input", { type: "search", placeholder: "Filter items…", "aria-label": "Filter items", onInput: filter });
  const onlyList = h("input", { type: "checkbox", onChange: filter });
  const counts = stores.map(() => h("td", { class: "c" }));
  const listCount = h("td", { class: "c" });

  const rows = entries.map(([id, item]) => {
    const tr = h("tr", {},
      h("td", { class: "sticky" }, cardLink(id, item.name), " ", h("small", { class: "muted" }, item.category)),
      h("td", { class: "c" }, h("input", {
        type: "checkbox", checked: !!item.want_now, "aria-label": `${item.name}: on my list`,
        onChange: (e) => { patch(state.data.items[id], { want_now: e.target.checked }); save(); count(); },
      })),
      h("td", { class: "place" }, item.trip_store ? state.data.stores[item.trip_store]?.name ?? "" : item.trip_place ?? ""),
      stores.map((s) => {
        const price = latestPrice(item, s.id);
        const mark = h("span", {});
        const btn = h("button", {
          type: "button",
          onClick: () => {
            const live = state.data.items[id];
            const next = CYCLE[(CYCLE.indexOf(cellState(live.links[s.id])) + 1) % CYCLE.length];
            setLink(live, s.id, CELL_LINK[next]);
            save();
            show();
            count();
          },
        }, mark, price ? h("small", {}, priceLabel(price)) : null);
        const show = () => {
          const now = cellState(state.data.items[id].links[s.id]);
          mark.textContent = MARKS[now];
          btn.className = `cell ${now}`;
          btn.setAttribute("aria-label", `${item.name} at ${s.name}: ${now}`);
        };
        show();
        return h("td", {}, btn);
      }));
    return { id, tr, name: item.name.toLowerCase() };
  });

  function count() {
    const list = rows.map((r) => state.data.items[r.id]).filter((it) => it?.want_now);
    listCount.textContent = list.length;
    stores.forEach((s, i) => { counts[i].textContent = list.filter((it) => cellState(it.links[s.id]) === "yes").length; });
  }
  function filter() {
    const q = search.value.trim().toLowerCase();
    for (const r of rows) r.tr.hidden = !r.name.includes(q) || (onlyList.checked && !state.data.items[r.id]?.want_now);
  }
  count();

  return h("div", {},
    h("div", { class: "toolbar" }, search, h("label", { class: "check" }, onlyList, " On my list only")),
    h("p", { class: "muted" }, "Tap a cell to change it: · unknown → ✓ sold here → ⛔ sold, but avoid → ✗ not sold here."),
    h("div", { class: "table-wrap" }, h("table", { class: "grid" },
      h("thead", {}, h("tr", {}, h("th", { class: "sticky" }, "Item"), h("th", {}, "List"), h("th", { class: "place" }, "Special trip"), stores.map((s) => h("th", {}, s.name)))),
      h("tbody", {}, rows.map((r) => r.tr)),
      h("tfoot", {}, h("tr", {}, h("td", { class: "sticky" }, "List items sold here"), listCount, h("td", {}), counts)))));
}

// ---------- Item details ----------

export function itemPage(id) {
  const item = state.data.items[id];
  if (!item) return h("p", { class: "card" }, "That item doesn't exist. ", h("a", { href: "#/" }, "Back to cards"));
  const stores = storeList();
  const nameOf = (sid) => state.data.stores[sid]?.name ?? "(removed store)";
  const live = () => state.data.items[id];
  const set = (fields) => { patch(live(), fields); save(); toast("Saved"); };

  const name = h("input", { value: item.name, required: true, onChange: () => {
    const value = name.value.trim();
    if (!value || itemEntries().some(([other, it]) => other !== id && it.name.toLowerCase() === value.toLowerCase())) {
      toast(value ? "Another item already has that name." : "An item needs a name.", true);
      name.value = live().name;
    } else set({ name: value });
  } });
  const unit = unitSelect({ onChange: () => set({ default_unit: unit.value }) });
  unit.prepend(h("option", { value: "" }, "—"));
  unit.value = item.default_unit ?? "";
  const shelf = h("input", { type: "number", min: "0", step: "1", value: item.shelf_life_days, onChange: () => valid(shelf) && set({ shelf_life_days: numberOrNull(shelf) }) });

  const storeRow = (s) => {
    const l = item.links[s.id] || {}, p = latestPrice(item, s.id);
    const update = (fields) => { setLink(live(), s.id, fields); save(); toast("Saved"); redraw(); };
    const quality = h("select", {
      "aria-label": `${s.name}: quality`, value: l.score ?? "",
      onChange: (e) => update({ carries: true, score: Number(e.target.value) || null }),
    }, options([["", "—"], ...Object.entries(SCORE_WORDS).map(([n, w]) => [n, `${n} ${w}`])]));
    const cost = h("select", { // "3?" is a guess
      "aria-label": `${s.name}: cost`, value: l.cost ? `${l.cost}${l.cost_guess ? "?" : ""}` : "",
      onChange: (e) => update({ carries: true, cost: parseInt(e.target.value, 10) || null, cost_guess: e.target.value.endsWith("?") }),
    }, options([["", "—"], ...Object.entries(COST_WORDS), ...Object.keys(COST_WORDS).map((n) => [`${n}?`, costText(n, true)])]));
    return h("tr", {},
      h("td", {}, s.name),
      h("td", {}, h("select", {
        "aria-label": `${s.name}: sold here`, value: l.carries === true ? "yes" : l.carries === false ? "no" : "",
        onChange: (e) => update({ carries: { yes: true, no: false }[e.target.value] ?? null }),
      }, options([["", "?"], ["yes", "Yes"], ["no", "No"]]))),
      h("td", {}, quality), h("td", {}, cost),
      h("td", {}, p ? [priceLabel(p), " ", h("small", { class: "muted" }, p.date)] : "—"),
      h("td", {}, h("input", { "aria-label": `${s.name}: note`, value: l.note, onChange: (e) => update({ note: e.target.value.trim() }) })));
  };

  const store = h("select", {}, options(stores.map((s) => [s.id, s.name])));
  const price = h("input", { type: "number", inputmode: "decimal", min: "0", step: "0.01", required: true });
  const size = h("input", { type: "number", inputmode: "decimal", min: "0.001", step: "any", value: 1, required: true });
  const priceUnit = unitSelect({ value: item.default_unit || "lb" });
  const date = h("input", { type: "date", value: today(), required: true });
  const sale = h("input", { type: "checkbox" });
  const history = Object.entries(item.prices).sort(([, a], [, b]) => b.date.localeCompare(a.date) || (b.at || "").localeCompare(a.at || ""));

  return h("div", {},
    h("p", {}, cardLink(id, "← Back to card")),
    h("section", { class: "card fields" },
      field("Name", name, "wide"),
      field("Category", h("input", { list: "cats", value: item.category, onChange: (e) => set({ category: e.target.value.trim() }) })),
      categoryList("cats"),
      field("Usual unit", unit), field("Shelf life (days)", shelf),
      field("Notes", h("textarea", { rows: 2, value: item.notes, onChange: (e) => set({ notes: e.target.value.trim() }) }), "wide"),
      h("div", { class: "wide" }, h("button", { type: "button", class: "danger", onClick: () => {
        if (!confirm(`Delete ${item.name} and all its prices?`)) return;
        delete state.data.items[id];
        save();
        location.hash = "#/";
      } }, "Delete item"))),
    h("section", { class: "card" }, h("h2", {}, "Stores"), h("div", { class: "table-wrap" }, h("table", { class: "list" },
      h("thead", {}, h("tr", {}, ["Store", "Sold here?", "Quality", "Cost", "Latest price", "Note"].map((t) => h("th", {}, t)))),
      h("tbody", {}, stores.map(storeRow))))),
    h("section", { class: "card" }, h("h2", {}, "Record a price"),
      h("form", { class: "fields", novalidate: true, onSubmit: (e) => {
        e.preventDefault();
        if (!store.value || !valid(price, size, date)) return;
        addPrice(live(), store.value, { price: Number(price.value), size: Number(size.value), unit: priceUnit.value, date: date.value, on_sale: sale.checked });
        save();
        cheer(e.submitter ?? e.target, live().name, { prices: 1 });
        redraw();
      } }, field("Store", store), field("Price ($)", price), field("Amount", size), field("Unit", priceUnit), field("Date", date),
      h("label", { class: "check" }, sale, " On sale"), h("div", { class: "wide" }, h("button", {}, "Add price"))),
      history.length ? h("div", { class: "table-wrap" }, h("table", { class: "list" },
        h("thead", {}, h("tr", {}, ["Date", "Store", "Price", "Unit price", ""].map((t) => h("th", {}, t)))),
        h("tbody", {}, history.map(([pid, p]) => h("tr", {},
          h("td", {}, p.date), h("td", {}, nameOf(p.store)), h("td", {}, priceLabel(p), p.on_sale ? " (sale)" : ""), h("td", {}, rateLabel(p)),
          h("td", {}, h("button", { type: "button", class: "link danger", onClick: () => {
            if (!confirm("Delete this price?")) return;
            delete live().prices[pid];
            patch(live(), {});
            save();
            redraw();
          } }, "Delete"))))))) : null));
}

// ---------- Trip plan ----------

let threshold = 15;

export function planPage() {
  const idOf = new Map(itemEntries().map(([id, it]) => [it, id]));
  const { list, plans, carriersOf, elsewhere } = buildPlan([...idOf.keys()], storeList(), threshold / 100);
  const link = (item) => cardLink(idOf.get(item), item.name);
  if (!list.length) return h("p", { class: "card" }, "Your list is empty. Tick “On my list” on an ", h("a", { href: "#/" }, "item card"), ".");

  const more = (title, items, open) => (items.length
    ? h("details", { open }, h("summary", {}, `${title} (${items.length})`), h("ul", {}, items)) : null);
  const bar = (p) => {
    const fill = h("span", {});
    fill.style.width = `${Math.round(p.coverage * 100)}%`;
    return h("div", { class: "bar", role: "img", "aria-label": `${Math.round(p.coverage * 100)}% of the list` }, fill);
  };
  const storeCard = (p, i) => h("section", { class: `card store-card${i === 0 && p.points ? " best" : ""}` },
    h("h2", {}, p.store.name, i === 0 && p.points ? h("small", {}, " · best fit") : null), bar(p),
    h("p", {}, h("b", {}, p.buy.length), " to buy · about ", h("b", {}, `$${p.total.toFixed(2)}`), p.unpriced ? h("span", { class: "muted" }, ` + ${p.unpriced} without a price`) : null),
    p.deliveryGap === null ? null : h("p", {}, p.deliveryGap > 0 ? `$${p.deliveryGap.toFixed(2)} short of free delivery` : "Free delivery"),
    p.urgentMissed.length ? h("p", { class: "warn" }, `Urgent, but not here: ${p.urgentMissed.map((it) => it.name).join(", ")}`) : null,
    h("ul", {}, p.buy.map((b) => h("li", {}, h("span", {}, link(b.item), " ", h("small", { class: "muted" },
      [b.price ? priceLabel(b.price) : b.cost ? costText(b.cost, b.guess) : "", b.score ? `${b.score}★` : "", b.trip ? "special trip" : ""].filter(Boolean).join(" · "))),
    h("button", { type: "button", class: "link", "aria-label": `Bought ${b.item.name}`, onClick: () => {
      patch(b.item, { want_now: false });
      save();
      redraw();
    } }, "✓ Bought")))),
    more("Skip here", p.skip.map((s) => h("li", {}, h("span", {}, link(s.item), h("span", { class: "muted" }, ` — ${s.reason}`)))), true),
    more("Worth checking here", p.check.map((it) => h("li", {}, h("span", {}, link(it),
      h("span", { class: "muted" }, ` — you guessed ${COST_WORDS[it.links[p.store.id].cost]}`))))),
    more("Not sold here", p.missing.map((it) => h("li", {}, link(it)))),
    more("Not sure", p.unknown.map((it) => h("li", {}, link(it)))));

  return h("div", {},
    h("div", { class: "toolbar" }, h("label", {}, "Skip an item if it's at least ", h("input", {
      class: "narrow", type: "number", min: "0", max: "100", value: threshold,
      onChange: (e) => { if (valid(e.target) && e.target.value !== "") { threshold = Number(e.target.value); redraw(); } },
    }), "% cheaper elsewhere")),
    h("p", { class: "muted" }, `${list.length} on your list. Stores are ranked by how much you'd buy there, weighted by urgency and quality, then by cost.`),
    elsewhere.length ? h("section", { class: "card" }, h("h2", {}, "Special trips"),
      h("ul", {}, elsewhere.map((it) => h("li", {}, h("span", {}, link(it), h("span", { class: "muted" }, ` — ${it.trip_place}`)))))) : null,
    h("div", { class: "cards" }, plans.map(storeCard)),
    h("section", { class: "card" }, h("h2", {}, "Where to get each item"), h("ul", {}, list.map((it) => h("li", {}, h("span", {}, link(it), h("span", { class: "muted" },
      ` — ${carriersOf.get(it).map((s) => (s.id === it.trip_store ? `${s.name} (special trip)` : s.name)).join(", ") || "no store recorded"}${it.trip_place && !it.trip_store ? `; special trip to ${it.trip_place}` : ""}`)))))));
}

// ---------- Stores ----------

const KINDS = [["in_person", "In person"], ["online", "Online"], ["both", "Both"]];

export function storesPage() {
  const taken = (name, id) => storeList(true).some((s) => s.id !== id && s.name.toLowerCase() === name.toLowerCase());
  const row = (s) => {
    const set = (fields) => { patch(state.data.stores[s.id], fields); save(); toast("Saved"); };
    const number = (key, props) => h("input", { class: "narrow", type: "number", "aria-label": `${s.name}: ${props.label}`, value: s[key], ...props,
      onChange: (e) => valid(e.target) && set({ [key]: numberOrNull(e.target) }) });
    return h("tr", {},
      h("td", {}, h("input", { "aria-label": "Store name", value: s.name, onChange: (e) => {
        const name = e.target.value.trim();
        if (!name || taken(name, s.id)) { toast(name ? "Another store already has that name." : "A store needs a name.", true); e.target.value = state.data.stores[s.id].name; } else set({ name });
      } })),
      h("td", {}, h("input", { "aria-label": `${s.name}: nicknames`, value: s.aliases, onChange: (e) => set({ aliases: e.target.value.trim() }) })),
      h("td", {}, h("select", { "aria-label": `${s.name}: type`, value: s.kind, onChange: (e) => set({ kind: e.target.value }) }, options(KINDS))),
      h("td", {}, number("free_delivery_min", { label: "free delivery minimum", min: "0", step: "0.01" })),
      h("td", {}, number("sort_order", { label: "order", step: "1" })),
      h("td", { class: "c" }, h("input", { type: "checkbox", "aria-label": `${s.name}: show`, checked: !!s.active, onChange: (e) => set({ active: e.target.checked }) })));
  };
  const name = h("input", { placeholder: "New store", "aria-label": "New store name", required: true });
  const kind = h("select", { "aria-label": "Type" }, options(KINDS));
  return h("section", { class: "card" }, h("h2", {}, "Stores"),
    h("p", { class: "muted" }, "Changes save as you go. Nicknames, separated by commas, help the app understand your notes."),
    h("div", { class: "table-wrap" }, h("table", { class: "list" },
      h("thead", {}, h("tr", {}, ["Name", "Nicknames", "Type", "Free delivery from ($)", "Order", "Show"].map((t) => h("th", {}, t)))),
      h("tbody", {}, storeList(true).map(row)))),
    h("form", { class: "inline", onSubmit: (e) => {
      e.preventDefault();
      const value = name.value.trim();
      if (!value || taken(value)) return toast(value ? "That store already exists." : "Enter a name.", true);
      addStore(state.data, value, kind.value);
      save();
      redraw();
    } }, name, kind, h("button", {}, "Add store")));
}

// ---------- Sync ----------

/** Sync and say what happened. Never throws. */
export async function syncNow() {
  try {
    const { pulled, pushed } = await sync();
    toast(pulled && pushed ? "Synced both ways" : pulled ? "Got new changes" : pushed ? "Changes uploaded" : "Already up to date");
  } catch (e) {
    toast(e.message, true);
  }
}

export function syncPage() {
  const backup = h("section", { class: "card" }, h("h2", {}, "Backup file"),
    h("div", { class: "inline" },
      h("button", { type: "button", onClick: () => {
        const url = URL.createObjectURL(new Blob([serialize(state.data)], { type: "application/json" }));
        h("a", { href: url, download: `pantry-run-${today()}.json` }).click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      } }, "Download"),
      h("label", {}, "Restore from a file: ", h("input", { type: "file", accept: ".json,application/json", onChange: async (e) => {
        const file = e.target.files[0];
        e.target.value = "";
        if (!file || !confirm("Replace everything on this device with that file?" + (state.sync ? " Your next sync will copy this to your other devices, including deletions." : ""))) return;
        try { restore(await file.text()); toast("Restored"); } catch (err) { toast(err.message, true); }
      } }))));

  if (state.sync) {
    return h("div", {}, h("section", { class: "card" }, h("h2", {}, "Sync"),
      h("p", {}, "Connected to ", h("b", {}, state.sync.repo), ` as “${state.sync.device}”.`),
      h("p", { class: "muted" }, `Last synced ${state.sync.at ? new Date(state.sync.at).toLocaleString() : "never"}. `,
        unsynced() ? "This device has changes that aren't uploaded yet." : "Nothing is waiting to upload."),
      h("div", { class: "inline" },
        h("button", { type: "button", onClick: async (e) => { e.target.disabled = true; await syncNow(); redraw(); } }, "Sync now"),
        h("button", { type: "button", class: "link danger", onClick: () => {
          if (!confirm("Disconnect this device? Your groceries stay here, and the token is removed.")) return;
          disconnect();
          redraw();
        } }, "Disconnect"))), backup);
  }

  const repo = h("input", { placeholder: "your-name/pantry-run-data", autocapitalize: "none", autocomplete: "off", spellcheck: "false", required: true });
  const token = h("input", { type: "password", autocomplete: "off", required: true });
  const device = h("input", { value: /iPhone/.test(navigator.userAgent) ? "iPhone" : /Mac/.test(navigator.userAgent) ? "Mac" : "", required: true });
  const go = h("button", {}, "Connect");
  return h("div", {}, h("section", { class: "card" }, h("h2", {}, "Connect your data"),
    h("p", {}, "Your groceries live in a private GitHub repository that only you can open. This page talks to GitHub directly."),
    h("ol", {},
      h("li", {}, "Create a ", h("b", {}, "private"), " repository for your data."),
      h("li", {}, h("a", { href: "https://github.com/settings/personal-access-tokens/new", target: "_blank", rel: "noopener" }, "Create a fine-grained token"),
        ". Under “Only select repositories”, choose just that one. Under permissions, set Contents to “Read and write”."),
      h("li", {}, "Paste it here. Make a separate token for each device, so you can cancel one without affecting the other.")),
    state.sample ? h("p", { class: "muted" }, "The sample data will be replaced, not uploaded.") : null,
    h("form", { class: "fields", novalidate: true, onSubmit: async (e) => {
      e.preventDefault();
      if (!valid(repo, token, device)) return;
      go.disabled = true;
      try { await connect(repo.value, token.value, device.value); toast("Connected"); redraw(); } catch (err) { toast(err.message, true); go.disabled = false; }
    } }, field("Repository", repo), field("Token", token), field("Name of this device", device), h("div", { class: "wide" }, go)),
    h("p", { class: "muted" }, "The token is stored on this device only. Don't connect on a computer you share.")),
  state.sample ? h("section", { class: "card" }, h("h2", {}, "Just trying it out?"),
    h("button", { type: "button", onClick: () => { startEmpty(); location.hash = "#/"; } }, "Clear the sample and start empty")) : null,
  backup);
}
