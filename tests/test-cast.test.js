const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const read = (name) => fs.readFileSync(path.join(__dirname, "..", "mods", "company-agents", name), "utf8");
const strip = (src) => src.replace(/^import .*$/gm, "").replace(/^export /gm, "");
const store = new Map();
const cast = new Function("shared", "setShared", `${strip(read("duck.js")).split("// Antigravity's arch")[0]}\n${strip(read("cast.js"))}\nreturn { castNext, castSpecies, castAgents, CAST_ORDER, CAST_BATCH_MS };`)(
  (k) => store.get(k), (k, v) => store.set(k, v));

const MIN = 60 * 1000;
const T0 = 20000 * 86400000;
const claude = (address, tab) => ({ address, tab, program: "claude" });

// First run: one figure per tab, shells left alone.
let state = cast.castNext(null, [claude("t1", "a"), claude("t2", "a"), claude("t3", "b"), { address: "t4", tab: "b", program: "zsh" }], T0);
assert.deepEqual([state.by.t1.s, state.by.t2.s, state.by.t3.s], ["crab", "crab", "bot"]);
assert.equal(state.by.t4, undefined);
assert.equal(cast.castNext(null, [], T0), null);

// A new agent after the first run takes the next figure, and one hired within five minutes shares it.
const all = [claude("t1", "a"), claude("t2", "a"), claude("t3", "b")];
state = cast.castNext(state, [...all, claude("t5", "a")], T0 + MIN);
assert.equal(state.by.t5.s, "penguin");
state = cast.castNext(state, [...all, claude("t5", "a"), claude("t6", "c")], T0 + 5 * MIN);
assert.equal(state.by.t6.s, "penguin");
// The window slides with each hire; past it the next figure comes up.
state = cast.castNext(state, [claude("t7", "c")], T0 + 9 * MIN);
assert.equal(state.by.t7.s, "penguin");
state = cast.castNext(state, [claude("t8", "c")], T0 + 15 * MIN);
assert.equal(state.by.t8.s, "arch");
// Nothing new: no write.
assert.equal(cast.castNext(state, [claude("t8", "c")], T0 + 16 * MIN), null);
// The line wraps round.
let s = state;
const seen = [];
for (let i = 0; i < cast.CAST_ORDER.length; i++) { s = cast.castNext(s, [claude(`w${i}`, "z")], T0 + (30 + i * 10) * MIN); seen.push(s.by[`w${i}`].s); }
assert.deepEqual(seen, ["herald", "sheep", "pi", "crab", "bot", "penguin", "arch"]);
// An agent gone for over a week is forgotten; one still around is kept.
s = cast.castNext(state, [claude("t8", "c")], T0 + 9 * 86400000);
assert.deepEqual(Object.keys(s.by), ["t8"]);

// castSpecies: the pick for an agent, the program's own figure otherwise.
store.set("pixel-hq.cast", state);
assert.equal(cast.castSpecies("t8", "claude"), "arch");
assert.equal(cast.castSpecies("nope", "claude"), "crab");
assert.equal(cast.castSpecies("t8", "zsh"), "sheep");
assert.equal(cast.castAgents([claude("t8", "c")], T0 + 16 * MIN), false);
console.log("PASS: figure casting by hire batch verified");
