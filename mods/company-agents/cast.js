// Which figure each agent wears. Agents hired within five minutes of each other share one; the next batch takes the next in line.
import { shared, setShared } from "herdr";
import { agentOf, speciesOf } from "./duck.js";

export const CAST_KEY = "pixel-hq.cast";
export const CAST_ORDER = ["crab", "bot", "penguin", "arch", "herald", "sheep", "pi"];
export const CAST_BATCH_MS = 5 * 60 * 1000;
const KEEP_DAYS = 7;
const after = (s) => CAST_ORDER[(CAST_ORDER.indexOf(s) + 1) % CAST_ORDER.length];

// The figure for a terminal address running `program`: its cast pick for an agent, the program's own otherwise.
export const castSpecies = (address, program) =>
  (agentOf(program) ? shared(CAST_KEY)?.by?.[address]?.s : null) ?? speciesOf(program);

// Next state for the agents in `list` ({ address, tab, program }), or null when nothing changes.
export function castNext(cur, list, now) {
  const day = Math.floor(now / 86400000);
  const by = { ...(cur?.by ?? {}) };
  let last = cur?.last ?? null;
  let dirty = false;
  const staff = list.filter((a) => a.address && agentOf(a.program));
  const fresh = staff.filter((a) => !by[a.address]);
  if (!cur) {
    // First run: the agents already at work get one figure per tab.
    if (!fresh.length) return null;
    const tabs = new Map();
    for (const a of fresh) {
      if (!tabs.has(a.tab)) { const s = last ? after(last.s) : CAST_ORDER[0]; tabs.set(a.tab, s); last = { s, t: 0 }; }
      by[a.address] = { s: tabs.get(a.tab), d: day };
    }
    dirty = true;
  } else if (fresh.length) {
    const s = last && now - last.t < CAST_BATCH_MS ? last.s : last ? after(last.s) : CAST_ORDER[0];
    for (const a of fresh) by[a.address] = { s, d: day };
    last = { s, t: now };
    dirty = true;
  }
  for (const a of staff) if (by[a.address].d !== day) { by[a.address] = { ...by[a.address], d: day }; dirty = true; }
  for (const k of Object.keys(by)) if (day - by[k].d > KEEP_DAYS) { delete by[k]; dirty = true; }
  return dirty ? { by, last } : null;
}

export function castAgents(list, now = Date.now()) {
  const next = castNext(shared(CAST_KEY) ?? null, list, now);
  if (next) setShared(CAST_KEY, next);
  return Boolean(next);
}
