// Made-up data for first-time visitors. Stores are generic on purpose: no real businesses.
import { addPrice, emptyData, setLink } from "./model.js";

export function sampleData() {
  const data = emptyData();
  const stamp = "2026-01-01T00:00:00.000Z";
  [
    ["corner", "Corner Store", "in_person", "corner"],
    ["farm", "Farm Stand", "in_person", "farm"],
    ["warehouse", "Warehouse", "in_person", "bulk store"],
    ["hall", "Food Hall", "in_person", "the hall"],
    ["online", "Online Shop", "online", "online"],
  ].forEach(([id, name, kind, aliases], i) => {
    data.stores[id] = { name, kind, aliases, sort_order: i, active: true, updated_at: stamp };
  });
  data.stores.online.free_delivery_min = 30;

  // name, category, urgency, on the list, {store: [score, cost, price, size, unit]}
  [
    ["Apples", "Produce", 2, true, { corner: [3, 2, 1.99, 1, "lb"], farm: [5, 3, 6, 2, "lb"], warehouse: [4, 1, 5.5, 5, "lb"] }],
    ["Milk", "Dairy", 3, true, { corner: [3, 2, 3.5, 1, "gallon"], warehouse: [3, 1, 5.8, 2, "gallon"] }],
    ["Bread", "Bakery", 1, true, { corner: [2, 2, 2.5, 1, "pack"], hall: [5, 3, 6, 1, "each"] }],
    ["Frozen peas", "Frozen", 1, false, { corner: [3, 3, 2.4, 12, "oz"], online: [3, 1, 4, 2, "lb"] }],
    ["Rice", "Pantry", 0, false, { online: [4, 1, 14, 10, "lb"] }],
    ["Coffee", "Pantry", 0, false, {}],
  ].forEach(([name, category, urgency, want_now, stores], i) => {
    const item = data.items[`sample${i}`] = { name, category, urgency, want_now, links: {}, prices: {} };
    for (const [id, [score, cost, price, size, unit]] of Object.entries(stores)) {
      addPrice(item, id, { price, size, unit });
      setLink(item, id, { score, cost });
    }
  });
  data.items.sample0.trip_store = "farm";
  setLink(data.items.sample2, "warehouse", { carries: true, cost: 1, cost_guess: true });
  setLink(data.items.sample5, "hall", { carries: true, cost: 3, cost_guess: true });
  return data;
}
