const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const src = fs.readFileSync(path.join(__dirname, "..", "mods", "company-hotkeys", "chords.js"), "utf8").replace(/^export /gm, "");
const { formatChord, bindingsFrom, chordLabels, footerHint } = new Function(`${src}\nreturn { formatChord, bindingsFrom, chordLabels, footerHint };`)();

assert.equal(formatChord("cmd-alt-left"), "Cmd + Alt + LEFT");
assert.equal(formatChord("cmd--"), "Cmd + -");
assert.equal(formatChord("-"), "-");
assert.equal(formatChord(""), "");

const raw = {
  global: { "ctrl-1": "space.select:1", "ctrl-9": "space.select:9", "cmd-=": "app.zoom_in", "cmd--": "app.zoom_out", "cmd-alt-[": "space.prev", "cmd-alt-]": "space.next" },
  terminal: { "cmd-c": "terminal.copy" },
};
const live = [
  { section: "global", keys: "ctrl-1", action: "space.select:1" },
  { section: "global", keys: "cmd-0", action: "app.zoom_reset" },
  { section: "terminal", keys: "cmd-v", action: "terminal.paste" },
];
const map = bindingsFrom(raw, live);

assert.deepEqual(map.get("space.select:1"), ["ctrl-1"]);
assert.deepEqual(chordLabels(map, { range: "space.select" }), ["Ctrl + 1 … Ctrl + 9"]);
assert.deepEqual(chordLabels(map, { range: "tab.select" }), []);
assert.deepEqual(chordLabels(map, { actions: ["app.zoom_in", "app.zoom_out", "app.zoom_reset"] }), ["Cmd + =", "Cmd + -", "Cmd + 0"]);
assert.deepEqual(chordLabels(map, { action: "terminal.copy" }), ["Cmd + C"]);
assert.deepEqual(chordLabels(map, { action: "terminal.paste" }), ["Cmd + V"]);
assert.deepEqual(chordLabels(map, { action: "space.new" }), []);
assert.equal(footerHint(map), "CMD + ALT + [ / CMD + ALT + ] SWITCH FLOORS");
assert.equal(footerHint(bindingsFrom({ global: { "ctrl-`": "mod.open:company-switcher" } }, [])), "CTRL + ` FLOOR SWITCHER");
assert.equal(footerHint(bindingsFrom(null, null)), "");

console.log("hotkey chords: ok");
