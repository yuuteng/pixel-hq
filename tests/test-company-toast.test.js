const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const light = {
  dim: "#9da6b3", popover: "#f4f6fa", chrome: "#d0d7e0", raised: "#e5eaf1",
  muted: "#596579", foreground: "#182233", ansi2: "#247347", done: "#2558a8",
  accent: "#344ab8", blocked: "#a32146", working: "#8c5700",
};
const lightPalette = {
  frame: "#9da6b3", fill: "#f4f6fa", shadow: "#d0d7e0",
  buttonFrame: "#9da6b3", buttonFill: "#e5eaf1", buttonShadow: "#d0d7e0",
  body: "#596579", buttonHover: "#182233", copied: "#247347", copy: "#344ab8",
};
const translucentLight = Object.fromEntries(
  Object.entries(light).map(([name, color]) => [name, color + "24"]),
);
const levels = [
  ["error", "ERR", light.blocked],
  ["warning", "WARN", light.working],
  ["success", "OK", light.ansi2],
  ["info", "INFO", light.accent],
];

function element() {
  const node = { items: [], attrs: {} };
  const view = new Proxy(node, {
    get(target, name) {
      if (name in target) return target[name];
      return (value, configure) => {
        switch (name) {
          case "child":
            assert.equal(configure, undefined, "child() takes one argument");
            target.items.push(value);
            break;
          case "children":
            target.items.push(...value);
            break;
          case "when":
            if (value) configure(view);
            break;
          case "hover": {
            const hover = element();
            value(hover);
            target.attrs.hover = hover.attrs;
            break;
          }
          default:
            target.attrs[name] = value;
        }
        return view;
      };
    },
  });
  return view;
}

function nodes(root) {
  return [root, ...root.items.filter((item) => typeof item !== "string").flatMap(nodes)];
}

function textNode(root, label) {
  const node = nodes(root).find((item) => item.items.includes(label));
  assert.ok(node, `Missing text: ${label}`);
  return node;
}

function colorsOf(root) {
  return new Set(nodes(root).flatMap(({ attrs }) =>
    [attrs.bg, attrs.border_color, attrs.text_color, attrs.hover?.text_color].filter(Boolean),
  ));
}

const host = { theme: translucentLight, props: {}, calls: [] };
let Toast, resolveLevel, resolveToastPalette;

test.before(async () => {
  const file = path.join(__dirname, "../mods/company-toast/main.js");
  const source = fs.readFileSync(file, "utf8").replace(
    /^import (\{.*?\}) from "(?:gpui-kit|gpui-base|herdr)";$/gm,
    "const $1 = globalThis.companyToastTestStubs;",
  );
  globalThis.companyToastTestStubs = {
    View: class {},
    div: element, image: element, h_flex: element, v_flex: element,
    theme: () => host.theme,
    props: () => host.props,
    run: (name, args) => host.calls.push(["run", name, args]),
    closeOverlay: (overlay) => host.calls.push(["closeOverlay", overlay]),
  };
  try {
    ({ default: Toast, resolveLevel, resolveToastPalette } = await import(
      "data:text/javascript;base64," + Buffer.from(source).toString("base64")
    ));
  } finally {
    delete globalThis.companyToastTestStubs;
  }
});

test("resolveLevel maps the four levels and falls back to info for unknown keys", () => {
  for (const [level, badge, color] of levels) {
    assert.deepEqual(resolveLevel(level, light), { badge, color, bg: color + "22", border: color + "66" });
  }
  for (const level of [undefined, "unknown", "toString", "constructor", "__proto__"]) {
    assert.deepEqual(resolveLevel(level, light), resolveLevel("info", light), String(level));
  }
  for (const theme of [null, undefined]) {
    assert.deepEqual(resolveLevel("info", theme), {
      badge: "INFO", color: "#89b4fa", bg: "#89b4fa22", border: "#89b4fa66",
    }, String(theme));
  }
});

test("resolveLevel normalizes hex colors and falls back through ansi2, done and the default", () => {
  for (const [accent, color] of [
    ["#ABCDEF56", "#ABCDEF"], ["#abc", "#aabbcc"], ["#abc4", "#aabbcc"],
    [" #abc ", "#aabbcc"], [" #11223344 ", "#112233"],
    ["#12345", "#89b4fa"], ["#123456zz", "#89b4fa"], ["#xyz", "#89b4fa"], [123, "#89b4fa"],
  ]) {
    assert.deepEqual(resolveLevel("info", { accent }), {
      badge: "INFO", color, bg: color + "22", border: color + "66",
    }, String(accent));
  }
  assert.equal(resolveLevel("success", light).color, "#247347");
  assert.equal(resolveLevel("success", { ansi2: "invalid", done: "#4568" }).color, "#445566");
  assert.equal(resolveLevel("success", { done: "invalid" }).color, "#a6e3a1");
});

test("resolveToastPalette maps light and dark themes, strips alpha and fills missing colors", () => {
  assert.deepEqual(resolveToastPalette(light), lightPalette);
  assert.deepEqual(resolveToastPalette(translucentLight), lightPalette);
  assert.deepEqual(resolveToastPalette({ ...light, dim: " #abc ", popover: " #11223344 " }), {
    ...lightPalette, frame: "#aabbcc", buttonFrame: "#aabbcc", fill: "#112233",
  });
  assert.deepEqual(resolveToastPalette({
    dim: "#3c4758", popover: "#1c202a", chrome: "#101218", raised: "#272e39",
    muted: "#a7b5c8", foreground: "#ecf1f8", ansi2: "invalid", done: "#61bc8a", accent: "#8ea9ed",
  }), {
    frame: "#3c4758", fill: "#1c202a", shadow: "#101218",
    buttonFrame: "#3c4758", buttonFill: "#272e39", buttonShadow: "#101218",
    body: "#a7b5c8", buttonHover: "#ecf1f8", copied: "#61bc8a", copy: "#8ea9ed",
  });
  for (const theme of [{}, null, undefined]) {
    assert.deepEqual(resolveToastPalette(theme), {
      frame: "#45475a", fill: "#181825", shadow: "#11111b",
      buttonFrame: "#45475a", buttonFill: "#313244", buttonShadow: "#11111b",
      body: "#a6adc8", buttonHover: "#ffffff", copied: "#a6e3a1", copy: "#89b4fa",
    }, String(theme));
  }
});

test("Toast.render uses only the light theme colors, including for a prototype level key", () => {
  for (const [level, badge, color] of [...levels, ["toString", "INFO", light.accent]]) {
    host.props = { level, title: "Notification", body: "Toast body" };
    const tree = new Toast().render();
    assert.deepEqual(tree.items.slice(0, 6).map(({ attrs }) => attrs.bg), [
      light.chrome, light.chrome, light.dim, light.dim, light.popover, light.popover,
    ]);
    const badgeNode = textNode(tree, badge);
    assert.equal(badgeNode.attrs.bg, color + "22");
    assert.equal(badgeNode.attrs.border_color, color + "66");
    assert.equal(badgeNode.attrs.text_color, color);
    assert.equal(textNode(tree, "Notification").attrs.text_color, color);
    assert.equal(textNode(tree, "Toast body").attrs.text_color, light.muted);
    assert.deepEqual(colorsOf(tree), new Set([
      light.chrome, light.dim, light.popover, light.muted, color, color + "22", color + "66",
    ]));
  }
});

test("login toast copies the command and redraws with the theme's copied color", () => {
  const command = "hc machine login builder";
  host.props = {
    level: "warning", body: `builder needs login; run ${command}`,
    overlay: "login-toast", action: { name: "login" },
  };
  const toast = new Toast();
  const tree = toast.render();
  assert.equal(textNode(tree, "builder NEEDS LOGIN").attrs.text_color, light.working);
  assert.equal(textNode(tree, command).attrs.text_color, light.muted);
  const button = nodes(tree).find(({ attrs }) => attrs.id === "toast-login-copy");
  assert.ok(button);
  assert.deepEqual(button.items.slice(0, 6).map(({ attrs }) => attrs.bg), [
    light.chrome, light.chrome, light.dim, light.dim, light.raised, light.raised,
  ]);
  assert.equal(button.attrs.hover.text_color, light.foreground);
  assert.equal(textNode(button, "COPY").attrs.text_color, light.accent);
  const colors = [
    light.chrome, light.dim, light.popover, light.muted, light.working, light.working + "22",
    light.working + "66", light.raised, light.foreground,
  ];
  assert.deepEqual(colorsOf(tree), new Set([...colors, light.accent]));

  button.attrs.on_click(null, {
    stop_propagation: () => host.calls.push(["stop"]),
    write_to_clipboard: (value) => host.calls.push(["clipboard", value]),
    notify: () => host.calls.push(["notify"]),
  });
  assert.deepEqual(host.calls, [["stop"], ["clipboard", command], ["notify"]]);
  const copiedTree = toast.render();
  assert.equal(textNode(copiedTree, "COPIED").attrs.text_color, light.ansi2);
  assert.deepEqual(colorsOf(copiedTree), new Set([...colors, light.ansi2]));

  tree.attrs.on_click();
  assert.deepEqual(host.calls.slice(3), [["run", "login", {}], ["closeOverlay", "login-toast"]]);
});
