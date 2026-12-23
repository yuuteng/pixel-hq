const NAMES = { ctrl: "Ctrl", alt: "Alt", shift: "Shift", cmd: "Cmd", pagedown: "PgDn", pageup: "PgUp", escape: "Esc", enter: "Enter" };

export function formatChord(chord) {
  if (!chord) return "";
  const minus = chord === "-" || chord.endsWith("--");
  const parts = minus ? [...chord.slice(0, -1).split("-").filter(Boolean), "-"] : chord.split("-");
  return parts.map((p) => NAMES[p.trim().toLowerCase()] ?? p.trim().toUpperCase()).join(" + ");
}

// action -> chords, from keys.json and the app's live bindings, global section first.
export function bindingsFrom(rawKeys, liveKeys) {
  const map = new Map();
  const add = (action, chord) => {
    if (!map.has(action)) map.set(action, []);
    if (!map.get(action).includes(chord)) map.get(action).push(chord);
  };
  for (const section of ["global", "terminal"]) {
    for (const [chord, action] of Object.entries(rawKeys?.[section] ?? {})) add(action, chord);
    for (const k of liveKeys ?? []) if (k.section === section) add(k.action, k.keys);
  }
  return map;
}

// Display labels for one sheet row: `action`, several `actions`, or a 1..9 `range` of `<range>:N`.
export function chordLabels(map, item) {
  if (item.range) {
    const first = map.get(`${item.range}:1`) ?? [];
    const last = map.get(`${item.range}:9`) ?? [];
    return first.map((chord, i) => (last[i] ? `${formatChord(chord)} … ${formatChord(last[i])}` : formatChord(chord)));
  }
  const actions = item.actions ?? [item.action];
  return [...new Set(actions.flatMap((a) => map.get(a) ?? []))].map(formatChord);
}

export function footerHint(map) {
  const one = (action) => formatChord((map.get(action) ?? [])[0]).toUpperCase();
  const [sw, prev, next] = [one("mod.open:company-switcher"), one("space.prev"), one("space.next")];
  return [sw && `${sw} FLOOR SWITCHER`, prev && next && `${prev} / ${next} SWITCH FLOORS`].filter(Boolean).join(" · ");
}
