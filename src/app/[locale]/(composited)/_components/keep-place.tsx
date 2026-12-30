"use client";

import {useEffect, useRef} from "react";
import {usePathname} from "next/navigation";
import {useBeforePaint} from "@/app/[locale]/(composited)/_components/use-kept";

/**
 * How a page stood when the reader left it: how far down, which folds were open, and where the fold nearest to the middle of
 * the screen began. (With folds open the scroll position alone is no measure: what is above may not be drawn yet.)
 */
type Left = {y: number; open: boolean[]; at: number; top: number};

/** By the name of the page's entry in the browser's history. */
const left = new Map<string, Left>();

/** The name of the entry that Back went to, where there is no Navigation API to ask. */
let cameBackTo: string | undefined;

/** The browser goes to the reader's place in the first frames after Back. */
const LANDING = 500;
/** (A word TypeScript 4.9 does not know yet.) */
const INSTANT = "instant" as ScrollBehavior;

const foldsOnPage = () => Array.from(document.querySelectorAll<HTMLDetailsElement>("main details"));

/** How the page of the browser's present entry stood, if it was left in this visit. */
function howItStood() {
    const entry = window.navigation ? window.navigation.currentEntry?.key : cameBackTo;
    return entry ? left.get(entry) : undefined;
}

function noteAs(entry: string) {
    const folds = foldsOnPage();
    // (A fold in a tab that is not shown is nowhere.)
    const tops = folds.map((fold) => fold.getClientRects().length ? fold.getBoundingClientRect().top : Infinity);
    const fromMiddle = tops.map((top) => Math.abs(top - window.innerHeight / 2));
    const at = Math.max(0, fromMiddle.indexOf(Math.min(...fromMiddle)));
    left.set(entry, {y: window.scrollY, open: folds.map((fold) => fold.open), at, top: tops[at]});
}

/** Opens the folds that were open, and puts the page where it stood by them. */
function reopen(was: Left) {
    const folds = foldsOnPage();
    // Another number of folds is another list: better all shut than the wrong ones open.
    if (!was.open.includes(true) || folds.length !== was.open.length) return;
    folds.forEach((fold, place) => { fold.open = was.open[place]; });
    if (was.top !== Infinity) window.scrollBy({top: folds[was.at].getBoundingClientRect().top - was.top, behavior: INSTANT});
}

/**
 * Goes to the place the address names (`#comments`) where it lies in a shut fold, and opens the fold. Browsers from 2026 do
 * that by themselves for a link on the page, but not for a page the router brings.
 */
function showNamedPlace(behavior?: ScrollBehavior) {
    const place = document.getElementById(window.location.hash.slice(1));
    const shut: HTMLDetailsElement[] = [];
    for (let fold = place?.closest("details"); fold; fold = fold.parentElement?.closest("details")) if (!fold.open) shut.push(fold);
    if (shut.length === 0) return;
    // At once: while a fold still slides open, what it holds is hidden, and the browser goes nowhere (globals.css).
    shut.forEach((fold) => { fold.dataset.atOnce = ""; fold.open = true; });
    place?.scrollIntoView({behavior});
    shut.forEach((fold) => { delete fold.dataset.atOnce; });
}

/** How long a place is looked for that is not on the page yet. */
const WAITING = 10_000;
/** What a reader does who no longer waits for it. */
const MOVES = ["wheel", "touchmove", "keydown", "pointerdown"];

/**
 * Where a page was not fetched yet, the router brings its loading screen first, finds no such place there, and stays at the
 * top. So the place is looked for until it comes, or until the reader moves. Gives back how to stop.
 */
function goWhenItComes() {
    const name = window.location.hash.slice(1);
    if (!name || document.getElementById(name)) return undefined;
    const looking = new MutationObserver(() => {
        const place = document.getElementById(name);
        if (!place) return;
        stop();
        showNamedPlace(INSTANT);
        place.scrollIntoView({behavior: INSTANT});
    });
    const late = window.setTimeout(() => stop(), WAITING);
    const stop = () => {
        looking.disconnect();
        window.clearTimeout(late);
        MOVES.forEach((move) => window.removeEventListener(move, stop));
    };
    MOVES.forEach((move) => window.addEventListener(move, stop, {passive: true}));
    looking.observe(document.body, {childList: true, subtree: true});
    return stop;
}

/**
 * Back shows a page as the reader left it. It is drawn anew, with every fold shut: so the open folds are noted when a page is
 * left, and opened again before it is painted. The browser's Navigation API tells of every way to leave a page. Without it
 * (browsers from before 2026) a page is noted when one of its links is pressed, and its entry keeps the name.
 */
export default function KeepPlace() {
    const pathname = usePathname();
    const drawn = useRef(pathname);

    useBeforePaint(() => {
        drawn.current = pathname;
        const was = howItStood();
        cameBackTo = undefined;
        if (!was) {
            showNamedPlace(INSTANT);
            return goWhenItComes();
        }
        // At once, so that they stand open and do not slide; and again when the page's lists and tabs have taken what was picked
        // from the address (`useKept`), still before the paint.
        reopen(was);
        queueMicrotask(() => reopen(was));
    }, [pathname]);

    useEffect(() => {
        const {navigation} = window;
        if (navigation) {
            const note = ({navigationType}: {navigationType: string}) => {
                // A new address for the same entry leaves nothing. The router writes one on every Back, while the page before still stands.
                if (navigationType !== "replace" && navigation.currentEntry) noteAs(navigation.currentEntry.key);
            };
            navigation.addEventListener("navigate", note);
            return () => navigation.removeEventListener("navigate", note);
        }
        const note = ({target}: MouseEvent) => {
            cameBackTo = undefined;
            if (!window.history.state || !(target instanceof Element) || !target.closest("a[href]")) return;
            const entry = `left-${Date.now()}`;
            noteAs(entry);
            window.history.replaceState({...window.history.state, entry}, "");
        };
        document.addEventListener("click", note, true);
        return () => document.removeEventListener("click", note, true);
    }, []);

    useEffect(() => {
        const {style} = document.documentElement;
        let landed = 0;
        const land = (event: PopStateEvent) => {
            // Without a state it is a link to a place on this page that was pressed just now. The page glides there (globals.css).
            if (!event.state) return showNamedPlace();
            cameBackTo = event.state.entry;
            // Back is no such link: Chrome would glide down the whole page.
            style.scrollBehavior = "auto";
            window.clearTimeout(landed);
            landed = window.setTimeout(() => { style.scrollBehavior = ""; }, LANDING);
            // And where the address names a place, Chrome goes to that, and not to where the reader was.
            const was = window.location.hash ? howItStood() : undefined;
            if (was) requestAnimationFrame(() => {
                if (drawn.current !== window.location.pathname) return;
                window.scrollTo({top: was.y, behavior: INSTANT});
                reopen(was);
            });
        };
        window.addEventListener("popstate", land);
        return () => window.removeEventListener("popstate", land);
    }, []);

    return null;
}
