const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const REPO = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(REPO, rel), "utf8");
const stripModule = (src) => src
  .replace(/^import\s+[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm, "")
  .replace(/^export\s+default\s+/gm, "const __default__ = ")
  .replace(/^export\s+/gm, "");

function element() {
  const node = { items: [], attrs: {}, clicks: [], mouseDowns: {} };
  const view = new Proxy(node, {
    get(target, name) {
      if (name in target) return target[name];
      return (...args) => {
        switch (name) {
          case "child":
            target.items.push(args[0]);
            break;
          case "children":
            target.items.push(...args[0]);
            break;
          case "when":
            if (args[0]) args[1](view);
            break;
          case "hover": {
            const h = element();
            args[0](h);
            target.attrs.hover = h.attrs;
            break;
          }
          case "on_click":
            target.clicks.push(args[0]);
            break;
          case "on_mouse_down":
            target.mouseDowns[args[0]] = args[1];
            break;
          default:
            target.attrs[name] = args.length <= 1 ? args[0] : args;
        }
        return view;
      };
    },
  });
  return view;
}

function nodes(root) {
  if (!root || typeof root !== "object" || !Array.isArray(root.items)) return [];
  return [root, ...root.items.flatMap(nodes)];
}

function byId(root, id) {
  return nodes(root).find((n) => n.attrs.id === id);
}

function texts(root) {
  return nodes(root).flatMap((n) => n.items.filter((x) => typeof x === "string"));
}

const THEME = {
  chrome: "#181825",
  surface: "#1e1e2e",
  raised: "#313244",
  hover: "#313244",
  selected: "#45475a",
  border: "#313244",
  input: "#585b70",
  foreground: "#cdd6f4",
  muted: "#a6adc8",
  dim: "#6c7086",
  accent: "#89b4fa",
  working: "#89b4fa",
  blocked: "#f38ba8",
  done: "#a6e3a1",
  idle: "#6c7086",
  ansi1: "#f38ba8",
  ansi2: "#a6e3a1",
  ansi3: "#f9e2af",
};

function makeHarness(initial = {}) {
  const state = {
    agents: initial.agents ?? [],
    terminals: initial.terminals ?? [],
    panes: initial.panes ?? [],
    spaces: initial.spaces ?? [{ id: "sp1", name: "alpha", active: true, machine: null, tabs: [{ id: "tab1", name: "main", named: true, active: true }] }],
    focused: initial.focused ?? { space: "sp1", tab: "tab1", pane: "p1", terminal: "t1", agent: "t1" },
    props: initial.props ?? { overlay: "ov-1" },
    shared: { ...(initial.shared ?? {}) },
    settings: { zoom: 1, ...(initial.settings ?? {}) },
    platform: initial.platform ?? "macos",
    calls: [],
    overlays: [],
    closed: [],
    badges: [],
    agentOrder: [],
  };

  const duckSrc = stripModule(read("mods/company-agents/duck.js"));
  const helpersSrc = stripModule(read("mods/company-agents/helpers.js"));
  const dialogsSrc = stripModule(read("mods/company-agents/dialogs.js"));
  const mainSrc = stripModule(read("mods/company-agents/main.js"));
  const statusSrc = stripModule(read("mods/company-status/main.js"));

  const env = {
    View: class {},
    div: element,
    svg: element,
    image: element,
    v_flex: element,
    h_flex: element,
    InputState: { new: () => ({ on() {}, value: () => "", set_value() {} }) },
    Input: { new: element },
    TextView: { markdown: element },
    agents: () => state.agents,
    terminals: () => state.terminals,
    panes: () => state.panes,
    spaces: () => state.spaces,
    focused: () => state.focused,
    props: () => state.props,
    theme: () => THEME,
    settings: () => state.settings,
    window: () => ({ platform: state.platform, visible: true }),
    layout: () => ({ id: "sidebar", size: { px: 320 } }),
    keys: () => [],
    checking: () => true,
    appHome: () => "/tmp/herdr-test",
    shared: (k) => state.shared[k],
    setShared: (k, v) => { state.shared[k] = v; },
    run: (name, args) => state.calls.push({ name, args }),
    openOverlay: (spec) => { state.overlays.push(spec); return `ov-${state.overlays.length}`; },
    closeOverlay: (id) => state.closed.push(id),
    setBadge: (text) => state.badges.push(text),
    setAgentOrder: (order) => { state.agentOrder = order; },
    exec: async () => ({ code: 0, stdout: "", stderr: "" }),
    hc: async () => ({ code: 0, stdout: "{}", stderr: "" }),
    readTextFile: async () => null,
    writeTextFile: async () => null,
    nextCommand: () => new Promise(() => {}),
    knownAgents: async () => [],
    figureFor: (space, status, height, waited, species) =>
      element().id(`mock-fig-${species}-${status}-${height}`).child(`${species}:${status}`),
    load: async () => null,
    scene: () => element().id("mock-scene"),
    sceneLayout: () => ({
      buildings: [],
      cx: 100,
      cy: 26,
      rr: 12,
      sign: { x: 84, y: 48, w: 32, h: 32 },
      board: { x: 36, y: 120, w: 180, h: 16 },
      rackX: 220,
      rackTop: 40,
      rackCab: 28,
      base: 150,
      cooler: { x: 190, y: 96, w: 20, h: 54 },
      plant: { x: 0, y: 66, w: 36, h: 84 },
    }),
    yHorizon: () => 160,
    Editor: class {},
    checkPixelHqUpdate: async () => {},
    executePixelHqUpdate: async () => {},
    getPixelHqChangelog: () => ({ label: "", entries: [] }),
    readInstalledRelease: async () => null,
    restorePixelHqUpdate: async () => {},
    snapshot: async () => new Map(),
    clashes: () => new Map(),
    hire: async () => ({ path: "/tmp", branch: "x", reused: false }),
    agentTaskArgv: () => [],
    setupOpenCode: async () => {},
    setupOpenCodeHp: async () => {},
    setupHermes: async () => {},
    announceHermes: () => {},
    setupClaude: async () => {},
    setupAntigravity: async () => {},
    setupCodex: async () => {},
    openHire: () => {},
    doHire: async () => {},
    castSpecies: (_address, program) => env.speciesOfProgram(program),
    castAgents: () => false,
    localStorage: {
      _map: new Map(),
      getItem(k) { return this._map.has(k) ? this._map.get(k) : null; },
      setItem(k, v) { this._map.set(k, String(v)); },
      removeItem(k) { this._map.delete(k); },
    },
  };

  const keys = Object.keys(env);
  const vals = Object.values(env);

  const duck = new Function(...keys, `${duckSrc}\nreturn { agentOf, speciesOf, duckWidth, duckMood, mood, DUCK_CENTER, IDLE_SNOOZE, IDLE_URGE };`)(...vals);
  env.speciesOfProgram = duck.speciesOf;
  const helpers = new Function(...keys, "speciesOf", "mood", `${helpersSrc}\nreturn { openFigures, find, box, narrow, toggleSidebar, leadPanes, title, RANK, kidStatus, ancestorAgentOf, blockedSubAgents, sortOf, SECTION, SECTION_STATUS, activityAll, dayKey, freshDay, duration, modelOf, vitalsTip, vitalsBars, progOf, CODEX_VITALS_PY, agyTranscriptVitals };`)(...vals, duck.speciesOf, duck.mood);
  const dialogs = new Function(...keys, ...Object.keys(duck), ...Object.keys(helpers), `${dialogsSrc}\nreturn { sortMenu, needsYou, workloadRows, workloadHeight, workloadView, todayView, changelog };`)(...vals, ...Object.values(duck), ...Object.values(helpers));
  const Agents = new Function(...keys, ...Object.keys(duck), ...Object.keys(helpers), ...Object.keys(dialogs), `${mainSrc}\nreturn __default__;`)(...vals, ...Object.values(duck), ...Object.values(helpers), ...Object.values(dialogs));
  const WorkspaceStatus = new Function(...keys, `${statusSrc}\nreturn __default__;`)(...vals);

  return { state, duck, helpers, dialogs, Agents, WorkspaceStatus };
}

test("activityAll collects recursive live descendants with cycle protection and stops at placed desks", () => {
  const { helpers } = makeHarness();
  const terms = [
    { address: "p1", state: "live", status: "working", program: { key: "claude", name: "Claude Code" }, labels: { "agent.threads": "2" } },
    { address: "c1", parent: "p1", state: "live", status: "working", name: "researcher", program: { key: "codex", name: "Codex" } },
    { address: "g1", parent: "c1", state: "live", status: "error", template: "linter", program: { key: "opencode", name: "OpenCode" } },
    { address: "dead", parent: "p1", state: "exited", status: "idle", name: "finished" },
    { address: "kept", parent: "p1", state: "live", status: "working", name: "kept-worker", program: { key: "claude", name: "Claude Code" } },
    { address: "kept-kid", parent: "kept", state: "live", status: { state: "done" }, program: { key: "agy", name: "Antigravity" } },
    // Cycle among unplaced descendants
    { address: "cyc1", parent: "g1", state: "live", status: null, name: "cycle-a" },
    { address: "cyc2", parent: "cyc1", state: "live", status: "working", name: "cycle-b" },
  ];
  // Introduce a parent cycle cyc1 -> cyc2 -> cyc1 via parent mutation on a separate root
  const cycleTerms = [
    ...terms,
    { address: "loop-root", state: "live", status: "working" },
    { address: "loop-a", parent: "loop-root", state: "live", status: "working", name: "A" },
    { address: "loop-b", parent: "loop-a", state: "live", status: "blocked", name: "B" },
  ];
  cycleTerms.find((t) => t.address === "loop-a").parent = "loop-b";
  cycleTerms.push({ address: "loop-entry", parent: "loop-root", state: "live", status: "working", name: "E" });
  cycleTerms.find((t) => t.address === "loop-b").parent = "loop-entry";

  // With `kept` placed on its own desk:
  const placed = new Set(["p1", "kept", "loop-root"]);
  const act = helpers.activityAll(cycleTerms, placed);

  const p1Interns = act.get("p1").interns;
  const p1Backed = p1Interns.filter((it) => it.address);
  const p1Threads = p1Interns.filter((it) => !it.address);

  assert.deepEqual(
    p1Backed.map(({ address, name, status, species, depth }) => ({ address, name, status, species, depth })),
    [
      { address: "c1", name: "researcher", status: "working", species: "bot", depth: 1 },
      { address: "g1", name: "linter", status: "blocked", species: "penguin", depth: 2 },
      { address: "cyc1", name: "cycle-a", status: "idle", species: "sheep", depth: 3 },
      { address: "cyc2", name: "cycle-b", status: "working", species: "sheep", depth: 4 },
    ],
  );
  // Label-based agent.threads remain without address
  assert.equal(p1Threads.length, 2);
  assert.ok(p1Threads.every((it) => !("address" in it) && it.status === "working" && it.species === "crab"));

  // Kept sub-agent owns its own descendant, and parent does not double-count it
  const keptInterns = act.get("kept").interns;
  assert.deepEqual(keptInterns, [
    { address: "kept-kid", name: "Antigravity", status: "idle", species: "arch", depth: 1 },
  ]);

  // Cycle protection terminates cleanly and visits each node at most once
  assert.deepEqual(
    act.get("loop-root").interns.map((it) => it.address),
    ["loop-entry", "loop-b", "loop-a"],
  );

  // Parking `kept` (removing it from `placed`) returns `kept` and `kept-kid` under `p1`
  placed.delete("kept");
  const afterPark = helpers.activityAll(cycleTerms, placed);
  assert.deepEqual(
    afterPark.get("p1").interns.filter((it) => it.address).map((it) => [it.address, it.depth]),
    [["c1", 1], ["g1", 2], ["cyc1", 3], ["cyc2", 4], ["kept", 1], ["kept-kid", 2]],
  );
});

test("office farm view gives kept sub-agents their own desk and makes interns and +N badge clickable", () => {
  const { state, Agents } = makeHarness({
    agents: [
      { address: "t1", pane: "p1", space: "sp1", space_name: "alpha", tab: "tab1", status: "working", seq: 1, pinned: false, focused: true, program: { key: "claude", name: "Claude Code" } },
      { address: "t-kept", pane: "p2", space: "sp1", space_name: "alpha", tab: "tab2", status: "working", seq: 2, pinned: false, focused: false, program: { key: "codex", name: "Codex" } },
    ],
    terminals: [
      { address: "t1", state: "live", status: "working", program: { key: "claude", name: "Claude Code" }, labels: { "agent.threads": "1" } },
      { address: "t-kept", parent: "t1", state: "live", status: "working", name: "Kept Worker", program: { key: "codex", name: "Codex" } },
      { address: "sub1", parent: "t1", state: "live", status: "working", name: "Worker 1", program: { key: "codex", name: "Codex" } },
      { address: "sub2", parent: "t1", state: "live", status: "blocked", name: "Worker 2", program: { key: "opencode", name: "OpenCode" } },
      { address: "sub3", parent: "t1", state: "live", status: "idle", name: "Worker 3", program: { key: "claude", name: "Claude Code" } },
      { address: "sub4", parent: "t1", state: "live", status: "error", name: "Worker 4", program: { key: "hermes", name: "Hermes" } },
    ],
    panes: [
      { pane: "p1", terminal: "t1", tab: "tab1", title: "main", program: { key: "claude", name: "Claude Code" } },
      { pane: "p2", terminal: "t-kept", tab: "tab2", title: "Kept Worker", program: { key: "codex", name: "Codex" } },
    ],
    props: {},
  });

  const view = new Agents();
  const cx = { notify() {}, spawn() {}, timer: { every() {} } };
  view.init({}, cx);
  view.size = { width: 420, height: 640 };

  const tree = view.render(cx);

  // Kept sub-agent is NOT filtered out and gets its own desk
  assert.ok(byId(tree, "pet-t1"), "Parent desk should render");
  assert.ok(byId(tree, "pet-t-kept"), "Kept sub-agent desk should render");
  assert.equal(byId(tree, "intern-t1-t-kept"), undefined, "Kept sub-agent should not duplicate as intern on parent desk");

  // Intern sprites have tight body-only, non-overlapping hitboxes (excluding duckMood's left ROOM margin)
  const intern1 = byId(tree, "intern-t1-sub1");
  const intern2 = byId(tree, "intern-t1-sub2");
  const intern3 = byId(tree, "intern-t1-sub3");
  const more = byId(tree, "intern-more-t1");
  assert.ok(intern1 && intern2 && intern3 && more, "All 3 intern hitboxes and +N badge should render");
  assert.ok(intern1.attrs.left + intern1.attrs.w <= intern2.attrs.left, "Intern 1 hitbox must not overlap Intern 2");
  assert.ok(intern2.attrs.left + intern2.attrs.w <= intern3.attrs.left, "Intern 2 hitbox must not overlap Intern 3");
  assert.ok(intern3.attrs.left + intern3.attrs.w <= more.attrs.left, "Intern 3 hitbox must not overlap +N badge");
  assert.ok("whitespace_nowrap" in more.attrs, "+N badge must prevent vertical line-wrapping");
  assert.equal(intern1.attrs.tooltip, "Worker 1 · working · click to peek");
  assert.equal(typeof intern1.mouseDowns.left, "function");

  let stoppedDown = false;
  intern1.mouseDowns.left({}, { stop_propagation() { stoppedDown = true; } });
  assert.equal(stoppedDown, true);
  assert.equal(view.drag, null, "Clicking an intern must not start desk drag");

  let stoppedClick = false;
  intern1.clicks[0]({}, { stop_propagation() { stoppedClick = true; } });
  assert.equal(stoppedClick, true);
  assert.deepEqual(state.calls.at(-1), { name: "terminal.peek", args: { terminal: "sub1" } });

  // +N overflow badge stops propagation and opens workload popup sized for sub-agent rows
  assert.ok(texts(more).includes("+2")); // 4 backed + 1 label thread = 5 interns, 3 shown -> +2

  let stoppedMore = false;
  more.mouseDowns.left({}, { stop_propagation() { stoppedMore = true; } });
  assert.equal(stoppedMore, true);

  more.clicks[0]({}, { stop_propagation() {} });
  const wlOverlay = state.overlays.at(-1);
  assert.equal(wlOverlay.props.workload, true);
  // 1 parent row (56) + 4 terminal-backed sub-agents (4 * 42) + 52 = 276
  assert.equal(wlOverlay.height, 276);

  // Needs You bell counts both blocked & error unplaced background sub-agents (sub2 + sub4 = 2)
  const bell = byId(tree, "ag-needs-you");
  assert.ok(bell, "Bell should appear when background sub-agents are blocked/error");
  assert.ok(texts(bell).includes("2"));
});

test("workloadView renders indented clickable sub-agent rows with peek and Keep actions", () => {
  const { state, dialogs } = makeHarness({
    agents: [
      { address: "t1", pane: "p1", space: "sp1", space_name: "alpha", tab: "tab1", status: "working", seq: 1, program: { key: "claude", name: "Claude Code" } },
      { address: "remote/t2", pane: "p2", space: "sp-remote", space_name: "vps-app", tab: "tab-r", status: "working", seq: 2, program: { key: "codex", name: "Codex" } },
    ],
    terminals: [
      { address: "t1", state: "live", status: "working", labels: { "agent.threads": "1" }, program: { key: "claude", name: "Claude Code" } },
      { address: "sub1", parent: "t1", state: "live", status: "working", name: "Planner", program: { key: "codex", name: "Codex" } },
      { address: "sub2", parent: "sub1", state: "live", status: "error", name: "Verifier", program: { key: "opencode", name: "OpenCode" } },
      { address: "remote/t2", state: "live", status: "working", program: { key: "codex", name: "Codex" } },
      { address: "remote/sub3", parent: "remote/t2", state: "live", status: "idle", name: "Remote Sub", program: { key: "claude", name: "Claude Code" } },
    ],
    panes: [
      { pane: "p1", terminal: "t1", tab: "tab1" },
      { pane: "p2", terminal: "remote/t2", tab: "tab-r" },
    ],
    spaces: [
      { id: "sp1", name: "alpha", active: true, machine: null, tabs: [{ id: "tab1", name: "main", named: true, active: true }] },
      { id: "sp-remote", name: "vps-app", active: false, machine: "remote", tabs: [{ id: "tab-r", name: "work", named: true, active: true }] },
    ],
    props: { workload: true, overlay: "ov-wl" },
  });

  const tree = dialogs.workloadView({}, THEME);
  assert.equal(tree.attrs.h, dialogs.workloadHeight());
  // 2 parent rows (112) + 3 terminal-backed sub rows (126) + 52 = 290
  assert.equal(tree.attrs.h, 290);

  const sub1Row = byId(tree, "wl-sub-sub1");
  const sub2Row = byId(tree, "wl-sub-sub2");
  assert.ok(sub1Row && sub2Row, "Indented child rows should render for terminal-backed interns");
  const wrapOf = (row) => nodes(tree).find((n) => n.items.includes(row));
  assert.ok(wrapOf(sub2Row).items.length > wrapOf(sub1Row).items.length, "Deeper descendant should carry an extra tree-line column");

  // Clicking sub-agent row peeks and closes overlay
  sub1Row.clicks[0]();
  assert.deepEqual(state.calls.at(-1), { name: "terminal.peek", args: { terminal: "sub1" } });
  assert.equal(state.closed.at(-1), "ov-wl");

  // Clicking KEEP on a remote sub-agent selects the remote machine's space first, then runs terminal.keep
  const keepRemote = byId(tree, "wl-keep-remote/sub3");
  assert.ok(keepRemote, "Remote sub-agent with a space on its machine should show KEEP button");
  let stopped = false;
  keepRemote.clicks[0]({}, { stop_propagation() { stopped = true; } });
  assert.equal(stopped, true);
  assert.deepEqual(state.calls.slice(-2), [
    { name: "space.select", args: { id: "sp-remote" } },
    { name: "terminal.keep", args: { terminal: "remote/sub3" } },
  ]);
  assert.equal(state.closed.at(-1), "ov-wl");
});

test("needsYou, todayView, and company-status include blocked and error background sub-agents", () => {
  const { state, dialogs, WorkspaceStatus } = makeHarness({
    agents: [
      { address: "t1", pane: "p1", space: "sp1", space_name: "alpha", tab: "tab1", status: "blocked", seq: 2, program: { key: "claude", name: "Claude Code" } },
      { address: "t2", pane: "p2", space: "sp1", space_name: "alpha", tab: "tab2", status: "idle", seq: 3, program: { key: "codex", name: "Codex" } },
    ],
    terminals: [
      { address: "t1", state: "live", status: "blocked", program: { key: "claude", name: "Claude Code" } },
      { address: "t2", state: "live", status: "idle", program: { key: "codex", name: "Codex" } },
      { address: "sub-b", parent: "t1", state: "live", status: "blocked", name: "Blocked Helper", program: { key: "codex", name: "Codex" } },
      { address: "sub-e", parent: "t2", state: "live", status: "error", name: "Errored Helper", program: { key: "opencode", name: "OpenCode" } },
      { address: "orphan", state: "live", status: "blocked", name: "External Terminal" },
      { address: "dead-b", parent: "t1", state: "exited", status: "blocked", name: "Exited Helper" },
    ],
    panes: [
      { pane: "p1", terminal: "t1", tab: "tab1", title: "Lead", program: { key: "claude", name: "Claude Code" } },
      { pane: "p2", terminal: "t2", tab: "tab2", title: "Reviewer", program: { key: "codex", name: "Codex" } },
    ],
    props: { needsYou: true, overlay: "ov-ny" },
  });

  const nyTree = dialogs.needsYou({}, THEME);
  assert.equal(nyTree.attrs.h, Math.min(440, Math.max(150, 52 + 3 * 56)));
  assert.ok(byId(nyTree, "ny-t1"));
  assert.ok(byId(nyTree, "ny-sub-b"));
  assert.ok(byId(nyTree, "ny-sub-e"));
  assert.equal(byId(nyTree, "ny-orphan"), undefined, "Non-sub-agent without parent should be excluded");
  assert.equal(byId(nyTree, "ny-dead-b"), undefined, "Exited sub-agent should be excluded");

  // Clicking a placed agent focuses its pane
  byId(nyTree, "ny-t1").clicks[0]();
  assert.deepEqual(state.calls.at(-1), { name: "pane.focus", args: { pane: "p1" } });
  assert.equal(state.closed.at(-1), "ov-ny");

  // Clicking a blocked background sub-agent runs terminal.peek and closes overlay
  byId(nyTree, "ny-sub-e").clicks[0]();
  assert.deepEqual(state.calls.at(-1), { name: "terminal.peek", args: { terminal: "sub-e" } });
  assert.equal(state.closed.at(-1), "ov-ny");

  // todayView Waiting on you includes blocked sub-agents (1 placed + 2 subs = 3)
  const todayTree = dialogs.todayView({}, THEME);
  assert.ok(texts(todayTree).includes("3"));

  // company-status pill, macOS Dock badge, popup height, and on-break count
  const statusView = new WorkspaceStatus();
  const statusTree = statusView.render();
  assert.equal(state.badges.at(-1), "3");
  const pill = byId(statusTree, "needs-you-pill");
  assert.ok(pill);
  assert.ok(texts(pill).includes("3 NEED YOU"));
  assert.ok(texts(statusTree).includes("1 ON BREAK"), "On-break count must only count placed agents");
  pill.clicks[0]();
  assert.equal(state.overlays.at(-1).height, 52 + 3 * 56);
});
