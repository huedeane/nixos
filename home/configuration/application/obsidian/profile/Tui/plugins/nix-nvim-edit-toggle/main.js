const { Plugin, Notice, setIcon, FileView } = require("obsidian");
const fs = require("fs");
const path = require("path");
const os = require("os");

const TERMINAL_PLUGIN_ID = "terminal";
const TARGET_FILE = path.join(process.env.XDG_RUNTIME_DIR || os.tmpdir(), "obsidian-nvim-target");
const CLAUDE_FILE = path.join(process.env.XDG_RUNTIME_DIR || os.tmpdir(), "obsidian-claude-target");
const NVIM_VIEW_TYPE = "nvim-edit-redirect";
const CLAUDE_KEY = "claude:";

// Text/code extensions that Obsidian can't display natively (so it would hand
// them to the OS / browser). Images, md, canvas, pdf, audio, video are left
// alone. Extensionless files (Makefile, Dockerfile) can't be registered.
const EXTENSIONS = [
  "json", "jsonc", "js", "mjs", "cjs", "ts", "tsx", "jsx",
  "css", "scss", "sass", "less",
  "html", "htm", "xml", "xhtml",
  "yaml", "yml", "toml", "ini", "cfg", "conf", "properties", "env",
  "sh", "bash", "zsh", "fish", "ps1", "bat",
  "lua", "vim",
  "py", "rb", "pl", "php",
  "go", "rs", "c", "h", "cpp", "hpp", "cc", "cxx", "java", "kt", "kts", "swift", "cs",
  "sql", "graphql", "gql",
  "txt", "log", "csv", "tsv",
  "nix", "diff", "patch",
  "tex", "bib",
  "r", "jl", "dart", "scala", "clj", "ex", "exs", "erl", "hs", "ml",
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class NvimRedirectView extends FileView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
  }
  getViewType() {
    return NVIM_VIEW_TYPE;
  }
  getDisplayText() {
    return this.file ? this.file.basename : "Neovim";
  }
  async onLoadFile(file) {
    // Don't spawn terminals while the workspace is restoring on startup.
    if (!this.plugin.app.workspace.layoutReady) {
      this.leaf.detach();
      return;
    }
    if (this.plugin.app.plugins.plugins[TERMINAL_PLUGIN_ID]) {
      await this.plugin.launchNvim(file, null);
    } else if (typeof this.plugin.app.openWithDefaultApp === "function") {
      // No terminal here — behave like Obsidian did (hand off to the OS).
      this.plugin.app.openWithDefaultApp(file.path);
    }
    this.leaf.detach();
  }
  async onUnloadFile() {}
}

module.exports = class NvimEditToggle extends Plugin {
  onload() {
    // filePath -> { termLeaf, sourceLeaf }
    this.sessions = new Map();
    this.apply = this.apply.bind(this);

    this.addCommand({
      id: "close-return",
      name: "Close Neovim and return to note",
      checkCallback: (checking) => {
        const entry = this.sessionForLeaf(this.app.workspace.activeLeaf);
        if (!entry) return false;
        if (!checking) this.closeSession(entry.key);
        return true;
      },
    });

    // Not available in other terminals, so they keep the hotkey for themselves
    this.addCommand({
      id: "toggle-nvim",
      name: "Edit in Neovim, or close it and return to the note",
      checkCallback: (checking) => {
        const leaf = this.app.workspace.activeLeaf;
        const entry = this.sessionForLeaf(leaf);
        if (entry && entry.key !== CLAUDE_KEY) {
          if (!checking) this.closeSession(entry.key);
          return true;
        }
        const view = leaf && leaf.view;
        if (!view || view.getViewType() !== "markdown" || !view.file) return false;
        if (!checking) this.toggle(view);
        return true;
      },
    });

    // Open non-image text/code files in nvim instead of the browser — but only
    // in vaults where the Terminal plugin exists (checked once layout is ready,
    // so plugin load order doesn't matter). Elsewhere, leave the default
    // browser/OS handling untouched.
    this.registerView(NVIM_VIEW_TYPE, (leaf) => new NvimRedirectView(leaf, this));

    this.app.workspace.onLayoutReady(() => {
      this.apply();
      if (!this.app.plugins.plugins[TERMINAL_PLUGIN_ID]) return;
      for (const ext of EXTENSIONS) {
        try {
          this.registerExtensions([ext], NVIM_VIEW_TYPE);
        } catch (e) {
          // extension already claimed by another plugin/core — skip it
        }
      }
    });
    this.registerEvent(this.app.workspace.on("active-leaf-change", this.apply));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      const s = this.sessions.get(oldPath);
      if (!s) return;
      this.sessions.delete(oldPath);
      this.sessions.set(file.path, s);
      this.nameTab(s.termLeaf, file);
    }));
    this.registerEvent(this.app.workspace.on("layout-change", this.apply));
  }

  apply() {
    // Forget sessions whose terminal tab was closed by hand or now shows something else
    const leaves = this.allLeaves();
    for (const [key, s] of this.sessions) {
      if (!leaves.includes(s.termLeaf) || s.termLeaf.view !== s.view) this.sessions.delete(key);
    }
    const leaf = this.app.workspace.activeLeaf;
    const view = leaf && leaf.view;
    if (view && view.getViewType && view.getViewType() === "markdown") {
      this.addNoteButton(view);
    }
    for (const l of leaves) this.addClaudeButton(l);
    for (const [key, s] of this.sessions) {
      if (s.termLeaf && s.termLeaf.view) this.addBackButton(s.termLeaf.view, key);
    }
  }

  // --- Note side: toggle button in the markdown view header -----------------

  addNoteButton(view) {
    const actions = view.containerEl && view.containerEl.querySelector(".view-header .view-actions");
    if (!actions) return;
    const btn = this.addToggleButton(actions, "nvim-edit-toggle", "terminal", () => this.toggle(view));
    const rightToggle = actions.querySelector(".hdr-sidebar-toggle.mod-right");
    if (rightToggle && rightToggle.nextElementSibling !== btn) {
      rightToggle.insertAdjacentElement("afterend", btn);
    }
    const nvimOpen = view.file && this.sessions.has(view.file.path);
    btn.toggleClass("is-active", !!nvimOpen);
    btn.setAttribute("aria-label", nvimOpen ? "Close Neovim" : "Edit in Neovim");
  }

  // Every main-area tab gets this one, note or not, since Claude Code opens the whole vault
  addClaudeButton(leaf) {
    const { leftSplit, rightSplit } = this.app.workspace;
    const root = leaf.getRoot();
    const session = this.sessions.get(CLAUDE_KEY);
    if (root === leftSplit || root === rightSplit) return;
    const actions = leaf.view && leaf.view.containerEl && leaf.view.containerEl.querySelector(".view-header .view-actions");
    if (!actions) return;
    const btn = this.addToggleButton(actions, "claude-code-toggle", "square-terminal", () => this.toggleClaude(leaf));
    const before = actions.querySelector(".nvim-edit-toggle") || actions.querySelector(".hdr-sidebar-toggle.mod-right");
    if (before && before.nextElementSibling !== btn) before.insertAdjacentElement("afterend", btn);
    btn.toggleClass("is-active", !!session);
    btn.setAttribute("aria-label", session ? "Close Claude Code" : "Open Claude Code");
  }

  addToggleButton(actions, cls, icon, onClick) {
    let btn = actions.querySelector(`.${cls}`);
    if (!btn) {
      btn = createEl("button", { cls: `clickable-icon view-action ${cls}` });
      setIcon(btn, icon);
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        onClick();
      });
      actions.prepend(btn);
    }
    return btn;
  }

  // --- Terminal side: "return to note" button -------------------------------

  addBackButton(view, key) {
    const actions = view.containerEl && view.containerEl.querySelector(".view-header .view-actions");
    if (actions) {
      if (actions.querySelector(".nvim-edit-back")) return;
      const btn = createEl("button", { cls: "clickable-icon view-action nvim-edit-back" });
      setIcon(btn, "corner-up-left");
      btn.setAttribute("aria-label", "Close terminal & return to note");
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        this.closeSession(key);
      });
      actions.prepend(btn);
      return;
    }
    const host = view.containerEl && view.containerEl.querySelector(".view-content");
    if (!host || host.querySelector(".nvim-edit-back-float")) return;
    const fb = createEl("button", { cls: "clickable-icon nvim-edit-back-float" });
    setIcon(fb, "corner-up-left");
    fb.setAttribute("aria-label", "Close terminal & return to note");
    fb.style.cssText =
      "position:absolute;top:8px;right:8px;z-index:50;background:var(--background-secondary);";
    fb.addEventListener("click", (e) => {
      e.preventDefault();
      this.closeSession(key);
    });
    host.appendChild(fb);
  }

  // --- Toggle / launch logic ------------------------------------------------

  async toggle(view) {
    const file = view.file;
    if (!file) return;
    if (this.sessions.has(file.path)) {
      this.closeSession(file.path);
    } else {
      await this.launchNvim(file, view.leaf, true);
    }
  }

  async toggleClaude(leaf) {
    if (this.sessions.has(CLAUDE_KEY)) this.closeSession(CLAUDE_KEY);
    else await this.launchNvim(null, leaf);
  }

  // Without a file it opens Claude Code in the vault
  // inPlace: the terminal takes over the note's own tab instead of a new one
  async launchNvim(file, sourceLeaf, inPlace) {
    if (!this.app.plugins.plugins[TERMINAL_PLUGIN_ID]) {
      new Notice("Terminal plugin is not enabled in this vault");
      return false;
    }
    const cmdId = this.findOpenCommand(!file);
    if (!cmdId) {
      new Notice("Terminal 'open default' command not found");
      return false;
    }

    try {
      if (file) {
        fs.writeFileSync(TARGET_FILE, this.absPath(file.path));
        fs.rmSync(CLAUDE_FILE, { force: true });
      } else {
        fs.writeFileSync(CLAUDE_FILE, this.absPath(""));
      }
    } catch (e) {
      console.error("nvim-edit-toggle: cannot write target file", e);
      new Notice("nvim-edit: cannot write target file");
      return false;
    }

    // An empty tab gets reused for the terminal, so compare terminals, not tabs
    const before = this.allLeaves().filter((l) => this.isTerminalLeaf(l));
    const note = inPlace ? this.saveNote(sourceLeaf) : null;
    if (note) this.lendTab(sourceLeaf);
    this.app.commands.executeCommandById(cmdId);

    let termLeaf = null;
    for (let i = 0; i < 40 && !termLeaf; i++) {
      await sleep(50);
      const active = this.app.workspace.activeLeaf;
      if (active && !before.includes(active) && this.isTerminalLeaf(active)) {
        termLeaf = active;
        break;
      }
      const added = this.allLeaves().filter((l) => !before.includes(l) && this.isTerminalLeaf(l));
      if (added.length) {
        termLeaf = added[added.length - 1];
        break;
      }
    }

    delete this.app.workspace.getLeaf;
    if (!termLeaf) {
      new Notice("nvim-edit: opened, but couldn't track the terminal tab");
      return false;
    }

    if (file) this.nameTab(termLeaf, file);
    this.sessions.set(file ? file.path : CLAUDE_KEY, {
      termLeaf,
      view: termLeaf.view,
      sourceLeaf: sourceLeaf === termLeaf ? null : sourceLeaf || null,
      note: sourceLeaf === termLeaf ? note : null,
    });
    if (note && note.state.pinned) termLeaf.setPinned(true);
    if (file) this.closeOnExit(termLeaf);
    [0, 100, 300, 600].forEach((d) => setTimeout(() => this.apply(), d));
    return true;
  }

  // The terminal plugin always asks for a new tab, so answer that one request with this tab
  lendTab(leaf) {
    const { workspace } = this.app;
    workspace.getLeaf = function (...args) {
      delete workspace.getLeaf;
      return args[0] === "tab" ? leaf : workspace.getLeaf(...args);
    };
  }

  // Quitting Neovim (:q) goes back to the note, instead of leaving a dead terminal
  async closeOnExit(leaf) {
    const { view } = leaf;
    for (let i = 0; i < 100 && !view.emulator; i++) await sleep(50);
    if (!view.emulator) return;
    try {
      await (await view.emulator.pseudoterminal).onExit;
    } catch (e) {
      return;
    }
    const entry = this.sessionForLeaf(leaf);
    if (entry && leaf.view === view && this.allLeaves().includes(leaf)) this.closeSession(entry.key);
  }

  saveNote(leaf) {
    const { currentMode } = leaf.view;
    const { backHistory = [], forwardHistory = [] } = leaf.history || {};
    return {
      state: leaf.getViewState(),
      scroll: currentMode && currentMode.getScroll(),
      history: { backHistory: [...backHistory], forwardHistory: [...forwardHistory] },
    };
  }

  // Puts the note back in the tab the terminal took over
  async restoreNote(leaf, note, path) {
    await leaf.setViewState({ ...note.state, state: { ...note.state.state, file: path }, active: true });
    // Back and forward should skip the terminal
    if (leaf.history) Object.assign(leaf.history, note.history);
    this.app.workspace.setActiveLeaf(leaf, { focus: true });
    this.apply();
    // Scrolling only works once the note is drawn, so try until it sticks
    for (let i = 0; note.scroll && i < 20; i++) {
      const mode = leaf.view.currentMode;
      if (!mode || Math.abs(mode.getScroll() - note.scroll) < 1) break;
      mode.applyScroll(note.scroll);
      await sleep(50);
    }
  }

  // Tab, view header and window title: "Card - Edit"
  nameTab(leaf, file) {
    const name = `${file.extension === "md" ? file.basename : file.name} - Edit`;
    leaf.view.getDisplayText = () => name;
    leaf.view.titleEl?.setText(name);
    leaf.updateHeader();
    this.app.workspace.updateTitle?.();
  }

  isTerminalLeaf(leaf) {
    const t = leaf && leaf.view && leaf.view.getViewType && leaf.view.getViewType();
    return !!t && t !== "markdown" && t !== "empty" && t !== NVIM_VIEW_TYPE;
  }

  closeSession(key) {
    const s = this.sessions.get(key);
    this.sessions.delete(key);
    if (s && s.note && this.app.vault.getAbstractFileByPath(key)) {
      this.restoreNote(s.termLeaf, s.note, key);
      return;
    }
    if (s && s.termLeaf) {
      try {
        s.termLeaf.detach();
      } catch (e) {
        /* already gone */
      }
    }
    if (s && s.sourceLeaf) {
      try {
        this.app.workspace.setActiveLeaf(s.sourceLeaf, { focus: true });
      } catch (e) {
        /* leaf may be gone */
      }
    }
    this.apply();
  }

  // --- Helpers --------------------------------------------------------------

  findOpenCommand(vaultRoot) {
    const cmds = this.app.commands.commands || {};
    const prefer = [
      `${TERMINAL_PLUGIN_ID}:open-terminal.default.current`,
      `${TERMINAL_PLUGIN_ID}:open-terminal.default.root`,
    ];
    // "current" needs an open note, "root" works from any tab
    if (vaultRoot) prefer.reverse();
    return prefer.find((id) => cmds[id]) || null;
  }

  sessionForLeaf(leaf) {
    if (!leaf) return null;
    for (const [key, s] of this.sessions) {
      if (s.termLeaf === leaf) return { key };
    }
    return null;
  }

  absPath(vaultRelPath) {
    const a = this.app.vault.adapter;
    if (typeof a.getFullPath === "function") return a.getFullPath(vaultRelPath);
    return path.join(a.basePath || "", vaultRelPath);
  }

  allLeaves() {
    const leaves = [];
    // Braces matter: returning anything stops the loop after the first tab
    this.app.workspace.iterateAllLeaves((l) => {
      leaves.push(l);
    });
    return leaves;
  }

  onunload() {
    delete this.app.workspace.getLeaf;
    document
      .querySelectorAll(".nvim-edit-toggle, .claude-code-toggle, .nvim-edit-back, .nvim-edit-back-float")
      .forEach((el) => el.remove());
  }
};
