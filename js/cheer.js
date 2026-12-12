// A small thank-you for adding information: groceries fly into the basket.
// It never blocks a tap, and people who prefer less motion get only the message.
import { today } from "./model.js";
import { save, state } from "./state.js";
import { toast } from "./ui.js";

const PRAISE = ["Nice!", "Good eye!", "Well spotted!", "That helps!", "Great detail!", "Smart shopping!", "Future you says thanks!"];
const FOOD = ["🍎", "🥕", "🍅", "🥬", "🍋", "🍞", "🧀", "🥚", "🍇", "🥦", "🍊", "🍄"];
const MILESTONES = [1, 10, 25, 50, 75, 100, 150, 200, 300, 400, 500];
const WORDS = { prices: ["price", "prices"], ratings: ["quality rating", "quality ratings"], costs: ["cost rating", "cost ratings"], trips: ["special trip", "special trips"], notes: ["note", "notes"], cards: ["new card", "new cards"] };

/** { prices: 2, notes: 1 } -> "2 prices and 1 note" */
export function describe(facts) {
  const parts = Object.entries(facts).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${WORDS[k][n === 1 ? 0 : 1]}`);
  return parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

/** What to say when the number of filled-in items reaches a milestone, or null. */
export function milestone(before, after, total) {
  if (after <= before) return null;
  if (after === total && total >= 5) return `All ${total} items filled in. Amazing work!`;
  const hit = MILESTONES.findLast((m) => before < m && after >= m);
  if (!hit) return null;
  return hit === 1 ? "Your first item is filled in. Great start!" : `${hit} items filled in. You're on a roll!`;
}

/** How many details were added today on this device. */
export const addedToday = () => (state.added?.date === today() ? state.added.count : 0);

let last = -1;
/** Celebrate new facts about an item. `from` is the button that was pressed. */
export function cheer(from, name, facts, reached = null) {
  const count = Object.values(facts).reduce((a, b) => a + b, 0);
  if (!count) return false;
  state.added = { date: today(), count: addedToday() + count };
  save();
  last = (last + 1 + Math.floor(Math.random() * (PRAISE.length - 1))) % PRAISE.length; // never twice in a row
  toast(reached ? `🎉 ${reached}` : `${PRAISE[last]} ${describe(facts)} for ${name}`);
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    fly(from, Math.min(3 + count, 10));
    if (reached) rain(26);
  }
  return true;
}

function piece(x, y, frames, timing) {
  const el = document.createElement("span");
  el.className = "fly";
  el.setAttribute("aria-hidden", "true");
  el.textContent = FOOD[Math.floor(Math.random() * FOOD.length)];
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  document.body.append(el);
  const animation = el.animate(frames, { fill: "both", ...timing });
  animation.onfinish = animation.oncancel = () => el.remove();
}

function fly(from, n) {
  const basket = document.querySelector(".brand img");
  const a = from.getBoundingClientRect(), b = basket.getBoundingClientRect();
  const x = a.left + a.width / 2 - 12, y = a.top;
  const dx = b.left + b.width / 2 - 12 - x, dy = b.top - y;
  for (let i = 0; i < n; i++) {
    const side = (Math.random() - 0.5) * 120;
    piece(x, y, [
      { transform: "translate(0, 0) scale(.4)", opacity: 0 },
      { transform: `translate(${side}px, -60px) scale(1.3)`, opacity: 1, offset: 0.3, easing: "ease-in" },
      { transform: `translate(${dx}px, ${dy}px) scale(.4) rotate(${side * 3}deg)`, opacity: 0.9 },
    ], { duration: 750, delay: i * 50, easing: "ease-out" });
  }
  basket.animate([
    { transform: "none" }, { transform: "scale(1.35) rotate(-10deg)" }, { transform: "scale(1.2) rotate(9deg)" }, { transform: "none" },
  ], { duration: 450, delay: 650 });
}

function rain(n) {
  for (let i = 0; i < n; i++) {
    const turn = (Math.random() - 0.5) * 500;
    piece(Math.random() * (innerWidth - 24), -40, [
      { transform: "none" }, { transform: `translateY(${innerHeight + 60}px) rotate(${turn}deg)` },
    ], { duration: 1300 + Math.random() * 900, delay: Math.random() * 500, easing: "ease-in" });
  }
}
