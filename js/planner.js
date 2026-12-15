// Trip planning: for the current list, which single store is best?
//
// Each store's share of the list is split into:
//   buy      carried here, and nothing meaningfully cheaper elsewhere
//   skip     scored 1 (avoid), worth a special trip somewhere else, at least `threshold` cheaper elsewhere, or (when the
//            prices can't be compared) it only seems expensive here
//   missing  not sold here
//   unknown  not recorded yet
// Costs marked as a guess are shown but never decide anything. Each store also lists
// the guesses worth checking there, for every item and not only the ones on the list.
//
// Stores are ranked by points = (urgency + 1) x your 1-5 quality score, where
// unscored counts as 3. An item worth a special trip counts only at that store,
// whatever it costs there, which pulls the plan towards it.
// Ties go to the fewest missing prices, then to the lowest estimated cost.
import { latestPrice } from "./model.js";
import { rate } from "./units.js";

const NEUTRAL = 3;

/** A special trip to somewhere that isn't one of your stores, as a pretend store; else undefined. */
const placeOf = (item) => (item.trip_place && !item.trip_store ? { name: item.trip_place } : undefined);

const points = (item, score) => (item.urgency + 1) * (score || NEUTRAL);

/** How the price seems there, if you've actually seen it. */
const seenCost = (link) => (link?.cost_guess ? null : link?.cost);

/** Why to buy this somewhere else, or null. Real prices decide when units convert. */
function cheaperElsewhere(item, store, carriers, threshold) {
  const here = rate(latestPrice(item, store.id));
  const costHere = seenCost(item.links[store.id]);
  let best = null, seems = null;
  for (const other of carriers) {
    if (other.id === store.id) continue;
    const there = rate(latestPrice(item, other.id));
    if (here && there && here.family === there.family) {
      if (there.value < here.value && there.value <= here.value * (1 - threshold) &&
          (!best || there.value < best.value)) best = { name: other.name, value: there.value };
      continue;
    }
    const cost = seenCost(item.links[other.id]);
    if (costHere === 3 && cost && cost < 3 && (!seems || cost < seems.cost)) seems = { name: other.name, cost };
  }
  if (best) return `${Math.round((1 - best.value / here.value) * 100)}% cheaper at ${best.name}`;
  if (seems) return `Seems expensive here; ${seems.name} seems ${seems.cost === 1 ? "cheap" : "fair"}`;
  return null;
}

/** `items` and `stores` are arrays; only active stores should be passed in. */
export function buildPlan(items, stores, threshold = 0.15) {
  const list = items.filter((it) => it.want_now)
    .sort((a, b) => b.urgency - a.urgency || a.name.localeCompare(b.name));
  const carriersOf = new Map(list.map((it) => [it, stores.filter((s) => {
    const l = it.links[s.id];
    return l?.carries === true && l.score !== 1;
  })]));
  const total = list.reduce((n, it) => n + it.urgency + 1, 0) || 1;

  const plans = stores.map((store) => {
    const p = { store, buy: [], skip: [], missing: [], unknown: [] };
    for (const item of list) {
      const link = item.links[store.id];
      const trip = carriersOf.get(item).find((s) => s.id === item.trip_store) ?? placeOf(item);
      if (link?.carries === false) p.missing.push(item);
      else if (!link?.carries) p.unknown.push(item);
      else if (link.score === 1) p.skip.push({ item, reason: link.note || "You scored it 1 (avoid)" });
      else {
        const reason = trip ? (trip === store ? null : `Worth a special trip to ${trip.name}`)
          : cheaperElsewhere(item, store, carriersOf.get(item), threshold);
        if (reason) p.skip.push({ item, reason });
        else p.buy.push({ item, price: latestPrice(item, store.id), score: link.score, cost: link.cost, guess: !!link.cost_guess, trip: !!trip });
      }
    }
    p.check = items.filter((it) => it.links[store.id]?.cost && it.links[store.id].cost_guess && !latestPrice(it, store.id))
      .sort((a, b) => a.name.localeCompare(b.name));
    p.total = p.buy.reduce((n, b) => n + (b.price?.price ?? 0), 0);
    p.unpriced = p.buy.filter((b) => !b.price).length;
    p.points = p.buy.reduce((n, b) => n + points(b.item, b.score), 0);
    p.coverage = p.buy.reduce((n, b) => n + b.item.urgency + 1, 0) / total;
    p.urgentMissed = list.filter((it) => it.urgency === 3 && !p.buy.some((b) => b.item === it));
    p.deliveryGap = store.kind !== "in_person" && store.free_delivery_min
      ? Math.max(0, store.free_delivery_min - p.total) : null;
    return p;
  });
  plans.sort((a, b) => b.points - a.points || a.unpriced - b.unpriced || a.total - b.total);
  const elsewhere = list.filter(placeOf);
  return { list, plans, carriersOf, elsewhere };
}
