import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, props, closeOverlay, keys, appHome, readTextFile } from "herdr";
import { bindingsFrom, chordLabels, footerHint } from "./chords.js";

const MONO = "JetBrains Mono, Menlo, monospace";

const notch = (c, [l, r, t, b]) => [
  div().absolute().left(l + 2).right(r + 2).top(t).bottom(b).bg(c),
  div().absolute().left(l).right(r).top(t + 2).bottom(b + 2).bg(c),
];
const box = (frame, fill, shadow) => [
  ...notch(shadow, [2, 0, 2, 0]),
  ...notch(frame, [0, 2, 0, 2]),
  ...notch(fill, [2, 4, 2, 4]),
];

const HOTKEY_CATEGORIES = [
  {
    category: "Workspace Floors",
    items: [
      { action: "mod.open:company-switcher", name: "Floor Switcher", desc: "Open floor switcher (hold the modifier and press again to cycle)" },
      { action: "space.next", name: "Next Floor", desc: "Switch to next workspace floor" },
      { action: "space.prev", name: "Previous Floor", desc: "Switch to previous workspace floor" },
      { action: "space.new", name: "New Floor", desc: "Create a new workspace floor" },
      { range: "space.select", name: "Jump to Floor 1–9", desc: "Jump directly to floor 1–9" },
      { action: "space.rename", name: "Rename Floor", desc: "Rename current workspace floor" },
    ],
  },
  {
    category: "Split Panes",
    items: [
      { action: "pane.split:right", name: "Split Right", desc: "Split active pane vertically to the right" },
      { action: "pane.split:down", name: "Split Down", desc: "Split active pane horizontally downward" },
      { action: "pane.close", name: "Close Pane", desc: "Close active workspace pane" },
      { action: "pane.zoom", name: "Toggle Zoom", desc: "Toggle maximize / restore active pane" },
      { action: "layout.switch", name: "Switch Layout", desc: "Switch active display layout" },
      { actions: ["pane.go:left", "pane.go:right", "pane.go:up", "pane.go:down"], name: "Focus Navigation", desc: "Navigate focus between adjacent panes" },
    ],
  },
  {
    category: "Tabs & Terminals",
    items: [
      { action: "tab.new", name: "New Tab", desc: "Open a new terminal tab in active pane" },
      { action: "tab.close", name: "Close Tab", desc: "Close current terminal tab" },
      { action: "tab.next", name: "Next Tab", desc: "Switch to next tab" },
      { action: "tab.prev", name: "Previous Tab", desc: "Switch to previous tab" },
      { range: "tab.select", name: "Jump to Tab 1–9", desc: "Jump directly to tab 1–9" },
      { action: "tab.rename", name: "Rename Tab", desc: "Rename current terminal tab" },
      { action: "terminal.copy", name: "Copy Selection", desc: "Copy selection from terminal" },
      { action: "terminal.paste", name: "Paste", desc: "Paste clipboard text into terminal" },
      { action: "terminal.search", name: "Search Terminal", desc: "Search scrollback buffer in terminal" },
    ],
  },
  {
    category: "System & Palette",
    items: [
      { action: "app.palette", name: "Command Palette", desc: "Open global command palette" },
      { action: "mod.open:company-music", name: "Pixel MusicBox", desc: "Toggle Pixel MusicBox player" },
      { action: "app.settings", name: "Settings", desc: "Open application settings" },
      { action: "app.help", name: "Help", desc: "Open help and documentation" },
      { action: "layout.toggle:sidebar", name: "Toggle Sidebar", desc: "Toggle left sidebar" },
      { actions: ["app.zoom_in", "app.zoom_out", "app.zoom_reset"], name: "Zoom In / Out / Reset", desc: "Adjust UI zoom scale" },
    ],
  },
];

export default class CompanyHotkeys extends View {
  init(_props, cx) {
    this.rawKeys = null;
    this.handle = cx.focus_handle();
    this.handle.focus();

    cx.spawn(async (cx) => {
      try {
        const home = appHome();
        const raw = await readTextFile(`${home}/keys.json`).catch(() => null);
        if (raw) {
          this.rawKeys = JSON.parse(raw);
          cx.notify();
        }
      } catch {}
    });
  }

  closeModal() {
    const ov = props()?.overlay;
    if (ov) {
      closeOverlay(ov);
    } else {
      run("overlay.close");
    }
  }

  getBindingsMap() {
    return bindingsFrom(this.rawKeys, keys());
  }

  render(cx) {
    const bindingsMap = this.getBindingsMap();

    return v_flex()
      .id("company-hotkeys")
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "escape") {
          this.closeModal();
          cx.stop_propagation();
        }
      })
      .size_full()
      .min_h(0)
      .relative()
      .children(box("#45475a", "#181825", "#11111b"))
      .child(
        v_flex()
          .relative()
          .size_full()
          .p(12)
          .gap(8)
          .font_family(MONO)
          .text_size(12)
          .child(
            h_flex()
              .h(30)
              .px(4)
              .pb(6)
              .items_center()
              .justify_between()
              .border_b(1)
              .border_color("#313244")
              .child(
                h_flex()
                  .gap(8)
                  .items_center()
                  .child(svg("mods/company-brand/keyboard.svg").size(15).text_color("#89b4fa"))
                  .child(
                    div()
                      .text_size(12)
                      .font_bold()
                      .text_color("#cdd6f4")
                      .child("HOTKEYS REFERENCE"),
                  )
                  .child(
                    div()
                      .px(5)
                      .py(1)
                      .bg("#89b4fa18")
                      .border_1()
                      .border_color("#89b4fa44")
                      .text_size(9)
                      .font_bold()
                      .text_color("#89b4fa")
                      .child("READ-ONLY"),
                  ),
              )
              .child(
                h_flex()
                  .id("btn-esc-hotkeys")
                  .relative()
                  .h(22)
                  .px(8)
                  .items_center()
                  .justify_center()
                  .cursor_pointer()
                  .children(box("#45475a", "#313244", "#11111b"))
                  .hover((s) => s.text_color("#ffffff"))
                  .on_click((_e, _cx) => this.closeModal())
                  .child(
                    div()
                      .font_family(MONO)
                      .text_size(9.5)
                      .font_bold()
                      .text_color("#a6adc8")
                      .child("ESC"),
                  ),
              ),
          )
      .child(
        v_flex()
          .id("hotkeys-scroll-area")
          .flex_1()
          .min_h(0)
          .gap(8)
          .overflow_y_scrollbar()
          .children(
            HOTKEY_CATEGORIES.map((cat, catIdx) =>
              v_flex()
                .id(`hotkey-cat-${catIdx}`)
                .p(6)
                .gap(5)
                .bg("#14141e")
                .border_1()
                .border_color("#262637")
                .child(
                  h_flex()
                    .px(8)
                    .py(3)
                    .bg("#1e1e2e")
                    .border_1()
                    .border_color("#313244")
                    .items_center()
                    .child(
                      div()
                        .font_bold()
                        .font_family(MONO)
                        .text_size(10)
                        .text_color("#89b4fa")
                        .child(`■ ${cat.category.toUpperCase()} ■`),
                    ),
                )
                .child(
                  v_flex()
                    .gap(3)
                    .children(
                      cat.items.map((item, itemIdx) => {
                        const boundChords = chordLabels(bindingsMap, item);

                        return h_flex()
                          .id(`hotkey-row-${catIdx}-${itemIdx}`)
                          .px(8)
                          .py(4)
                          .bg("#181825")
                          .border_1()
                          .border_color("#262637")
                          .items_center()
                          .justify_between()
                          .hover((s) => s.bg("#222334").border_color("#3b3e5b"))
                          .child(
                            v_flex()
                              .flex_1()
                              .min_w(0)
                              .gap(1)
                              .child(
                                div()
                                  .font_family(MONO)
                                  .text_size(11)
                                  .font_bold()
                                  .text_color("#cdd6f4")
                                  .child(item.name),
                              )
                              .child(
                                div()
                                  .font_family(MONO)
                                  .text_size(9)
                                  .text_color("#6c7086")
                                  .child(item.desc),
                              ),
                          )
                          .child(
                            h_flex()
                              .gap(4)
                              .items_center()
                              .flex_wrap()
                              .children(
                                boundChords.length > 0
                                  ? boundChords.map((chord) =>
                                      div()
                                        .px(6)
                                        .py(1.5)
                                        .bg("#11111b")
                                        .border_1()
                                        .border_color("#45475a")
                                        .text_size(9)
                                        .font_bold()
                                        .font_family(MONO)
                                        .text_color("#89b4fa")
                                        .child(chord),
                                    )
                                  : [
                                      div()
                                        .font_family(MONO)
                                        .text_size(11)
                                        .text_color("#585b70")
                                        .child("—"),
                                    ],
                              ),
                          );
                      }),
                    ),
                ),
            ),
          ),
      )
          .child(
            h_flex()
              .h(24)
              .px(6)
              .items_center()
              .justify_between()
              .border_t(1)
              .border_color("#313244")
              .font_family(MONO)
              .text_size(9)
              .text_color("#6c7086")
              .child(footerHint(bindingsMap))
              .child("ESC CLOSE"),
          ),
      );
  }
}
