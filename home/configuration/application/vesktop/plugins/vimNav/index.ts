import definePlugin from "@utils/types";
import { findLazy } from "@webpack";
import { ComponentDispatch } from "@webpack/common";

// Copied in from vim-mode by vesktop.nix
import { mountHints, showHints, unmountHints } from "./hints/hints";

const SCROLL_STEP = 60;
const PENDING_G_MS = 1000;

// Discord's own shortcuts, found by their first key combo
const findKeybind = (combo: string) => findLazy(m => m?.binds?.[0] === combo && typeof m.action === "function");
const nextChannel = findKeybind("alt+down");
const previousChannel = findKeybind("alt+up");
const nextServer = findKeybind("mod+alt+down");
const previousServer = findKeybind("mod+alt+up");

let pendingG = 0;

// The open dialog's or chat's scroll area, otherwise the biggest one on screen
function getScroller(): Element | undefined {
    const dialog = [...document.querySelectorAll("[role='dialog'][aria-modal='true']")].pop();
    const chat = document.querySelector("[data-list-id='chat-messages']")?.closest("[class*='scroller_']");
    if (!dialog && chat) return chat;

    const area = (el: Element) => el.clientWidth * el.clientHeight;
    return [...(dialog ?? document).querySelectorAll("[class*='scroller']")]
        .filter(el => el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY))
        .sort((a, b) => area(b) - area(a))[0];
}

const scrollBy = (top: number, behavior: ScrollBehavior = "auto") => getScroller()?.scrollBy({ top, behavior });
const scrollHalfPage = (direction: number) => scrollBy(direction * (getScroller()?.clientHeight ?? 0) / 2, "smooth");
const scrollTo = (end: "top" | "bottom") => {
    const scroller = getScroller();
    scroller?.scrollTo({ top: end === "top" ? 0 : scroller.scrollHeight });
};

function openHints() {
    // The hints ignore keys while a text box is focused
    (document.activeElement as HTMLElement | null)?.blur();
    showHints();
}

function pressG() {
    const isSecond = Date.now() - pendingG < PENDING_G_MS;
    pendingG = isSecond ? 0 : Date.now();
    if (isSecond) scrollTo("top");
}

// All with Ctrl held, capitals with Shift too
const keys: Record<string, (event: KeyboardEvent) => void> = {
    j: () => scrollBy(SCROLL_STEP),
    k: () => scrollBy(-SCROLL_STEP),
    d: () => scrollHalfPage(1),
    u: () => scrollHalfPage(-1),
    g: pressG,
    G: () => scrollTo("bottom"),
    J: e => nextChannel.action(e, "alt+down"),
    K: e => previousChannel.action(e, "alt+up"),
    L: e => nextServer.action(e, "mod+alt+down"),
    H: e => previousServer.action(e, "mod+alt+up"),
    f: openHints,
    "/": () => ComponentDispatch.dispatch("FOCUS_SEARCH", { prefillCurrentChannel: true })
};

function onKeyDown(event: KeyboardEvent) {
    const { key } = event;
    if (!event.ctrlKey || event.altKey || event.metaKey || !Object.hasOwn(keys, key)) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    if (key !== "g") pendingG = 0;
    keys[key](event);
}

export default definePlugin({
    name: "VimNav",
    description: "Vim keys with Ctrl held: j/k d/u gg/G scroll, J/K channels, H/L servers, f link hints, / search",
    authors: [{ name: "huedeane", id: 0n }],

    start() {
        // Its own plain f key stays off, Ctrl+F opens the hints
        mountHints(() => false, () => "");
        window.addEventListener("keydown", onKeyDown, true);
    },

    stop() {
        unmountHints();
        window.removeEventListener("keydown", onKeyDown, true);
    }
});
