import { describe, milestone } from "../js/cheer.js";
import { equal, merge } from "../js/merge.js";
import { addPrice, checkData, emptyData, latestPrice, setLink, setPrice } from "../js/model.js";
import { parseNote } from "../js/notes.js";
import { buildPlan } from "../js/planner.js";
import { sampleData } from "../js/sample.js";
import { priceLabel, rateLabel } from "../js/units.js";

const results = [];
function test(name, fn) {
  try { fn(); results.push(`ok    ${name}`); } catch (e) { results.push(`FAIL  ${name}\n      ${e.message}`); }
}
function same(actual, expected, what = "") {
  if (!equal(actual, expected)) throw new Error(`${what} got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
}

const A = { id: "a", name: "Corner Store", kind: "in_person", aliases: "corner, CS" };
const B = { id: "b", name: "Farm Stand", kind: "in_person", aliases: "farm" };
const C = { id: "c", name: "Shop!", kind: "online", free_delivery_min: 35 };
const item = (name, more = {}) => ({ name, urgency: 1, want_now: true, links: {}, prices: {}, ...more });

for (const [text, scores, costs, trip, guesses = {}] of [
  ["Hmm... farm one is good, but corner is manageable. not worth bringing me to farm just for this", { b: 4, a: 3 }, {}, ""],
  ["Farm Stand is good but pricey. CS is manageable.", { b: 4, a: 3 }, { b: 3 }, null],
  ["Corner and farm are good", { a: 4, b: 4 }, {}, null],
  ["Farm is the best, Shop! seems expensive", { b: 5 }, { c: 3 }, null],
  ["Corner isn’t good", { a: 2 }, {}, null],
  ["farm is better than corner", { b: 4 }, {}, null],
  ["cheaper at farm than corner", {}, { b: 1 }, null],
  ["Farm has great prices but the quality is bad", { b: 2 }, { b: 1 }, null],
  ["corner is not cheap", {}, { a: 3 }, null],
  ["Avoid corner. I wouldn't make a special trip", { a: 1 }, {}, ""],
  ["not worth buying at corner", { a: 1 }, {}, null],
  ["farm is worth the trip", { b: 5 }, {}, "b"],
  ["Farm is pricey but worth a special trip. Corner is manageable", { b: 5, a: 3 }, { b: 3 }, "b"],
  ["Worth a special trip to farm", { b: 5 }, {}, "b"],
  ["corner and farm are worth the trip", { a: 5, b: 5 }, {}, null],
  ["corner is probably cheap, farm is expensive", {}, { a: 1, b: 3 }, null, { a: true }],
  ["I guess farm is pricey", {}, { b: 3 }, null, { b: true }],
  ["Farm is good but expensive, I guess", { b: 4 }, { b: 3 }, null, { b: true }],
  ["I guess, corner is fairly priced. Farm is cheap", {}, { a: 2, b: 1 }, null, { a: true }],
  ["not sure if corner is cheap", {}, { a: 1 }, null, { a: true }],
  ["farm is probably good", { b: 4 }, {}, null],
  ["need two cans for the stew", {}, {}, null],
  ["", {}, {}, null],
]) test(`note: ${text || "(empty)"}`, () => same(parseNote(text, [A, B, C]), { scores, costs, guesses, trip }));

test("units convert within a family only", () => {
  same(rateLabel({ price: 4, size: 24, unit: "oz" }), "$2.67/lb");
  same(rateLabel({ price: 6, size: 1, unit: "bag" }), "");
  same(priceLabel({ price: 4, size: 24, unit: "oz" }), "$4.00 for 24 oz");
  same(priceLabel({ price: 1.99, size: 1, unit: "lb" }), "$1.99/lb");
});

const skips = (it) => Object.fromEntries(buildPlan([it], [A, B]).plans.filter((p) => p.skip.length).map((p) => [p.store.id, p.skip[0].reason]));
test("plan: cheaper elsewhere, across units", () => {
  const it = item("Rice");
  addPrice(it, "a", { price: 10, size: 5, unit: "lb" });
  addPrice(it, "b", { price: 2.2046226, size: 1, unit: "kg" });
  same(skips(it), { a: "50% cheaper at Farm Stand" });
  it.trip_store = "a"; // worth it even though it costs more
  same(skips(it), { b: "Worth a special trip to Corner Store" });
  setLink(it, "a", { carries: false }); // not sold there after all
  same([it.trip_store, skips(it)], [undefined, {}]);
});
test("plan: packages use the impression instead", () => {
  const it = item("Onions");
  addPrice(it, "a", { price: 9, size: 1, unit: "bag" });
  addPrice(it, "b", { price: 1, size: 1, unit: "bag" });
  same(skips(it), {});
  setLink(it, "a", { cost: 3 });
  setLink(it, "b", { cost: 1 });
  same(skips(it), { a: "Seems expensive here; Farm Stand seems cheap" });
});
test("plan: a guess never skips a store, but is worth checking", () => {
  const it = item("Nuts");
  setLink(it, "a", { carries: true, cost: 3, cost_guess: true });
  setLink(it, "b", { carries: true, cost: 1 });
  same(skips(it), {});
  const plan = () => Object.fromEntries(buildPlan([it], [A, B]).plans.map((p) => [p.store.id, p]));
  same([plan().a.check.length, plan().b.check.length, plan().a.buy[0].guess], [1, 0, true]);
  setLink(it, "a", { cost_guess: false });
  same(it.links.a, { carries: true, cost: 3 });
  same(skips(it), { a: "Seems expensive here; Farm Stand seems cheap" });
  setLink(it, "b", { cost_guess: true });
  same(skips(it), {});
  addPrice(it, "b", { price: 4, size: 1, unit: "bag" });
  same(plan().b.check.length, 0); // seen now
  setLink(it, "b", { cost: null });
  same(it.links.b, { carries: true });
});
test("plan: quality ranks stores unless one is worth a special trip", () => {
  const it = item("Tomatoes");
  setLink(it, "a", { carries: true, score: 3 });
  setLink(it, "b", { carries: true, score: 5 });
  const top = () => buildPlan([it], [A, B]).plans[0].store.id;
  same(top(), "b");
  it.trip_store = "a";
  same(top(), "a");
  it.trip_store = "gone"; // a hidden or deleted store changes nothing
  same([top(), skips(it)], ["b", {}]);
  delete it.trip_store;
  it.trip_place = "Bakery"; // somewhere that isn't one of your stores
  same([skips(it), buildPlan([it], [A, B]).elsewhere.length], [{ a: "Worth a special trip to Bakery", b: "Worth a special trip to Bakery" }, 1]);
  delete it.trip_place;
  setLink(it, "a", { score: 1, note: "mushy" });
  same(skips(it), { a: "mushy" });
});
test("plan: ties prefer known prices; delivery gap", () => {
  const it = item("Tea");
  setLink(it, "a", { carries: true });
  addPrice(it, "c", { price: 5, size: 1, unit: "box" });
  const { plans } = buildPlan([it], [A, C]);
  same([plans[0].store.id, plans[0].deliveryGap], ["c", 30]);
});

test("prices: a same-day edit corrects, and zero is kept", () => {
  const it = item("Milk");
  setPrice(it, "a", { price: 3, size: 1, unit: "gallon" });
  setPrice(it, "a", { price: 0, size: 1, unit: "gallon" });
  same(Object.keys(it.prices).length, 1);
  same(latestPrice(it, "a").price, 0);
  setLink(it, "a", { carries: false });
  same(it.links.a, { carries: false });
});

const base = { items: { x: { name: "X", urgency: 1, want_now: true, updated_at: "1" }, y: { name: "Y", updated_at: "1" } } };
const edit = (id, fields, at) => { const d = structuredClone(base); Object.assign(d.items[id], fields, { updated_at: at }); return d; };
test("merge: different fields of one item are both kept", () =>
  same(merge(base, edit("x", { want_now: false }, "2"), edit("x", { urgency: 3 }, "3")).items.x,
    { name: "X", urgency: 3, want_now: false, updated_at: "3" }));
test("merge: the later edit of one field wins, whichever side it's on", () => {
  same(merge(base, edit("x", { urgency: 2 }, "2"), edit("x", { urgency: 3 }, "3")).items.x.urgency, 3);
  same(merge(base, edit("x", { urgency: 2 }, "4"), edit("x", { urgency: 3 }, "3")).items.x.urgency, 2);
});
test("merge: deletions carry over, but an edited item survives", () => {
  const gone = structuredClone(base);
  delete gone.items.y;
  same(Object.keys(merge(base, gone, structuredClone(base)).items), ["x"]);
  same(Object.keys(merge(base, structuredClone(base), gone).items), ["x"]);
  same(merge(base, gone, edit("y", { notes: "hi" }, "2")).items.y.notes, "hi");
});
test("merge: additions on both sides are kept", () => {
  const mine = structuredClone(base), theirs = structuredClone(base);
  mine.items.p = { name: "P" };
  theirs.items.q = { name: "Q" };
  same(Object.keys(merge(base, mine, theirs).items).sort(), ["p", "q", "x", "y"]);
});

test("cheer: describes what was added", () => {
  same(describe({ prices: 2, ratings: 1, costs: 0, notes: 1 }), "2 prices, 1 quality rating and 1 note");
  same(describe({ prices: 1 }), "1 price");
});
test("cheer: milestones only when one is passed", () => {
  same(milestone(0, 1, 106), "Your first item is filled in. Great start!");
  same(milestone(9, 10, 106), "10 items filled in. You're on a roll!");
  same([milestone(10, 10, 106), milestone(10, 11, 106), milestone(11, 10, 106)], [null, null, null]);
  same(milestone(105, 106, 106), "All 106 items filled in. Amazing work!");
});

test("data files are checked", () => {
  checkData(sampleData());
  checkData(emptyData());
  for (const bad of [null, [], {}, { version: 2, stores: {}, items: {} }, { version: 1, stores: {}, items: { a: 1 } }]) {
    let threw = false;
    try { checkData(bad); } catch { threw = true; }
    same(threw, true, JSON.stringify(bad));
  }
});

const failed = results.filter((r) => r.startsWith("FAIL")).length;
const summary = `${results.join("\n")}\n\n${failed ? `${failed} FAILED` : "All passed"} (${results.length} tests)`;
if (typeof document !== "undefined") document.getElementById("out").textContent = summary;
else print(summary); // macOS's built-in jsc
