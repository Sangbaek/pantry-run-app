// Units a price can be quoted in, and conversion to a comparable rate.
// Units convert within a family only. Packages (a bag, a bunch) have no fixed
// size, so they're never compared; enter the weight or count instead.

// unit: [family, how many base units it holds]
export const UNITS = {
  lb: ["weight", 1], oz: ["weight", 1 / 16], kg: ["weight", 2.2046226], g: ["weight", 0.0022046226],
  each: ["count", 1], dozen: ["count", 12],
  "fl oz": ["volume", 1], pint: ["volume", 16], quart: ["volume", 32], gallon: ["volume", 128],
  ml: ["volume", 0.033814], L: ["volume", 33.814],
  bag: ["package"], bunch: ["package"], pack: ["package"], box: ["package"],
  bottle: ["package"], can: ["package"], jar: ["package"],
};
const BASE = { weight: "lb", count: "each", volume: "fl oz" };

const money = (n) => `$${n.toFixed(2)}`;

/** {family, value: price per base unit}, or null if it can't be compared. */
export function rate(p) {
  const [family, factor] = (p && UNITS[p.unit]) || [];
  return factor && p.size > 0 ? { family, value: p.price / (p.size * factor) } : null;
}

/** "$4.00 for 24 oz", "$1.99/lb", or "$4.00" when there's no unit. */
export function priceLabel(p) {
  if (!p.unit) return money(p.price);
  return !p.size || p.size === 1 ? `${money(p.price)}/${p.unit}` : `${money(p.price)} for ${p.size} ${p.unit}`;
}

/** "$2.67/lb", or "" when the price can't be converted. */
export function rateLabel(p) {
  const r = rate(p);
  return r ? `${money(r.value)}/${BASE[r.family]}` : "";
}
