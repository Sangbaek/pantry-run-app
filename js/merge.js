// Three-way merge of plain JSON objects. `base` is what both devices last agreed on.
// A field changed on one side only takes that side's value, so two devices can even
// edit different parts of the same item. If both changed the same field, the record
// with the later `updated_at` wins. An edited record beats a deleted one.

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export function equal(a, b) {
  if (a === b) return true;
  if (!isObject(a) || !isObject(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => equal(v, b[i]));
  }
  // undefined and "not there" mean the same thing, as they do in JSON
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => equal(a[k], b[k]));
}

export function merge(base, mine, theirs, mineIsNewer = true) {
  if (equal(mine, theirs)) return mine;
  if (equal(mine, base)) return theirs;
  if (equal(theirs, base)) return mine;
  if (isObject(mine) && isObject(theirs)) {
    const newer = mine.updated_at === theirs.updated_at ? mineIsNewer
      : (mine.updated_at || "") > (theirs.updated_at || "");
    const out = {};
    for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
      const v = merge(isObject(base) ? base[k] : undefined, mine[k], theirs[k], newer);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (mine === undefined && isObject(theirs)) return theirs;
  if (theirs === undefined && isObject(mine)) return mine;
  return mineIsNewer ? mine : theirs;
}
