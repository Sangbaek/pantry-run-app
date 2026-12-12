// Small DOM helpers. Text always goes in as text, never as HTML.

const PROPERTIES = new Set(["value", "checked", "disabled", "hidden", "selected", "htmlFor"]);

/** h("button", { class: "link", onClick: fn }, "Save") */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== ""));
  // After the children, so a select's value finds its options.
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith("on")) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (PROPERTIES.has(k)) el[k] = v ?? "";
    else if (k.startsWith("aria-")) el.setAttribute(k, String(v));
    else if (v !== null && v !== undefined && v !== false) el.setAttribute(k, v === true ? "" : v);
  }
  return el;
}

export function toast(message, isError = false) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.className = isError ? "error" : "";
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.hidden = true; }, isError ? 6000 : 3000);
}

/** Options for a select: [[value, label], ...] */
export const options = (pairs) => pairs.map(([value, label]) => h("option", { value }, label));

/** "" -> null, otherwise a number. */
export const numberOrNull = (input) => (input.value === "" ? null : Number(input.value));

/** True if every field is valid; otherwise points at the first bad one. */
export function valid(...inputs) {
  const bad = inputs.find((el) => !el.checkValidity());
  bad?.reportValidity();
  return !bad;
}
