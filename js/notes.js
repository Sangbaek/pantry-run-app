// Turn a casual note into per-store quality scores and cost impressions.
// Plain English-only rules: no model, no network.
//
//   "Farm Stand is pricey but worth a special trip. Corner Store is manageable."
//   -> Farm Stand: quality 5, expensive, special trip; Corner Store: quality 3
//
// Nicknames come from each store's own "aliases" field, so no real store names live here.

// Checked in order; an earlier match claims its words. Cost: 1 cheap, 2 fair, 3 expensive.
const OPINIONS = [
  ["costs", 1, "(?:good|great|best|nice|amazing|low|lower|lowest) (?:price|prices|deal|deals|value)|cheap|cheaper|cheapest|bargain|inexpensive"],
  ["costs", 3, "(?:bad|high|higher|crazy|terrible) (?:price|prices)|expensive|pricey|pricier|overpriced"],
  ["costs", 2, "(?:fair|ok|okay|fine|decent|average|normal) (?:price|prices)|(?:fairly|reasonably) priced|reasonable"],
  ["scores", 1, "avoid|skip|never (?:buy|again)|(?:don't|do not|wouldn't) (?:buy|get)|not worth|terrible|awful|horrible|worst|hate|disgusting|rotten"],
  ["scores", 3, "manageable|ok|okay|fine|decent|acceptable|alright|all right|so-so|average|good enough|will do|passable|tolerable"],
  ["scores", 5, "best|amazing|excellent|perfect|love|favou?rite|go-to|great"],
  ["scores", 4, "good|nice|fresh|better|prefer|i like|recommend|worth it"],
  ["scores", 2, "meh|bad|mediocre|poor|worse|low quality|bland"],
].map(([kind, score, words]) => [kind, score, new RegExp(`\\b(?:${words})\\b`, "g")]);

// Marks a cost opinion as a guess rather than something seen.
const GUESS = /\b(?:probably|maybe|perhaps|might|likely|(?:i|my) guess|guessing|not sure(?: if| whether)?|i assume|i imagine|i bet|should be)\b/g;
const NEGATED = { scores: { 5: 3, 4: 2, 3: 2, 2: 3, 1: 3 }, costs: { 1: 3, 2: 3, 3: 2 } };
const NEGATION = /(?:\bnot|n't|\bnever|\bno)(?: \w+){0,2} $/;
const TRIP = /(?:\bnot|n't|\bno)\b[^.;!?\n]*?(?:\b(?:special|separate|extra|another) trip\b|\bworth (?:a|the) (?:trip|drive)\b|\b(?:just|only) for (?:this|that|it|these|them)\b)[^.;!?\n,]*/g;
const WORTH_TRIP = /\bworth (?:a|the) (?:special |separate )?(?:trip|drive)\b/g;
const TRIP_MARK = "§"; // stands in for "worth a trip" until its store is known
const CLAUSE = /[,;!?\n]|\.(?!\d)|\b(?:but|though|although|while|whereas|however|and)\b/;

const tidy = (text) => String(text || "").toLowerCase().replace(/’/g, "'").replace(/[ \t]+/g, " ");
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Map of every name a store goes by (lower case) to its id. */
function storeNames(stores) {
  const names = new Map();
  for (const s of stores) {
    const name = tidy(s.name).trim();
    const own = [name, name.replace(/[!?. ]+$/, ""), name.replace(/'/g, "")];
    for (const n of [...own, ...tidy(s.aliases).split(",").map((a) => a.trim())]) {
      if (n && !names.has(n)) names.set(n, s.id);
    }
  }
  return names;
}

/** Every opinion in a clause, as [kind, score]. */
function opinionsIn(clause) {
  const found = [], taken = [];
  for (const [kind, score, pattern] of OPINIONS) {
    for (const m of clause.matchAll(pattern)) {
      const end = m.index + m[0].length;
      if (taken.some(([b, e]) => m.index < e && end > b)) continue;
      taken.push([m.index, end]);
      found.push([kind, NEGATION.test(clause.slice(0, m.index)) ? NEGATED[kind][score] : score]);
    }
  }
  return found;
}

/** -> {scores: {storeId: 1-5}, costs: {storeId: 1-3}, guesses: {storeId: true}, trip: storeId | "" | null}
 *  guesses marks the costs that are only a guess. trip is the store worth a special trip,
 *  "" when the note says it isn't worth one, or null when it doesn't say. */
export function parseNote(text, stores) {
  text = tidy(text);
  let trip = null;
  const withoutTrip = text.replace(TRIP, "."); // the store named in it isn't being rated
  if (withoutTrip !== text) {
    trip = "";
    text = withoutTrip;
  } else {
    text = text.replace(WORTH_TRIP, `great ${TRIP_MARK}`);
  }

  const idOf = storeNames(stores);
  if (!idOf.size) return { scores: {}, costs: {}, guesses: {}, trip };
  const names = [...idOf.keys()].sort((a, b) => b.length - a.length).map(escapeRe).join("|");
  // Not \b at the ends: a name can end in punctuation.
  const storeRe = new RegExp(`(?<!\\w)(${names})(?:'s)?(?!\\w)`, "g");
  // "better than Corner Store": that one is only the yardstick, so it gets no score.
  text = text.replace(new RegExp(`\\b(?:than|over|instead of|as)(?: the)? (?:${names})(?!\\w)`, "g"), " ");

  const found = { scores: {}, costs: {} };
  const guesses = {};
  let current = [], waiting = false, guessNext = false;
  for (const clause of text.split(CLAUSE)) {
    const mentioned = [...clause.matchAll(storeRe)].map((m) => idOf.get(m[1]));
    const plain = clause.replace(storeRe, " ");
    const rest = plain.replace(GUESS, " ");
    const opinions = opinionsIn(rest);
    let guess = rest !== plain;
    if (guess && !mentioned.length && !opinions.length) {
      // "Expensive, I guess" looks back; "I guess, ..." looks ahead.
      for (const id of current) if (found.costs[id]) guesses[id] = true;
      guessNext = !current.length;
      continue;
    }
    if (opinions.length) {
      guess ||= guessNext;
      guessNext = false;
    }
    if (mentioned.length) {
      // "A and B are good": A is still waiting for its opinion.
      current = waiting ? [...current, ...mentioned] : mentioned;
      waiting = !opinions.length;
    } else if (opinions.length) {
      waiting = false;
    }
    if (clause.includes(TRIP_MARK) && current.length === 1) trip = current[0]; // one store only, or it's unclear
    for (const id of current) {
      for (const [kind, score] of opinions) {
        (found[kind][id] ??= []).push(score);
        if (guess && kind === "costs") guesses[id] = true;
      }
    }
  }
  const average = (byStore) => Object.fromEntries(Object.entries(byStore).map(
    ([id, v]) => [id, Math.floor(v.reduce((a, b) => a + b, 0) / v.length + 0.5)]));
  return { scores: average(found.scores), costs: average(found.costs), guesses, trip };
}
