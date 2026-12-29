"use client";

import {useEffect, useRef, useState, useSyncExternalStore} from "react";
import Link from "@/app/[locale]/_components/link";
import {useHeaderMenu} from "@/app/[locale]/(composited)/_components/header-menu";

/**
 * The Ark's band in the site's menu (the owner, 12-05, UI clean-up: "this entire top bar could be put into the main
 * menu when on the Ark page, so we can remove it from view"). The /ark page hands its live figures and words in
 * (`ArkMenuFill`, while it is mounted); the header draws them as an "Ark" section at the top of the phone's drawer and,
 * from xl up, behind one small button beside the language switch. Off the Ark nothing is handed in and nothing is drawn.
 */

export type ArkMenuState = {
    title: string;
    howHref: string;
    how: string;
    figures: Array<{value: string; label: string}> | null;
};

let current: ArkMenuState | null = null;
const listeners = new Set<() => void>();
function setArkMenu(next: ArkMenuState | null) {
    current = next;
    listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
}
function useArkMenu() {
    return useSyncExternalStore(subscribe, () => current, () => null);
}

/** The link to How the Ark works the page handed in (its language's), or null before it has. */
export function useArkMenuHowHref(): string | null {
    return useArkMenu()?.howHref ?? null;
}

/** The xl button's opener while it is on the screen (null: none showing: a narrower window keeps it in the drawer). */
let opener: (() => boolean) | null = null;
/**
 * The /ark toolbar's "More" menu, About the Ark (the owner's UI clean-up, 12-05): opens this panel. False when there is
 * no button on the screen to open (the caller follows its link to How the Ark works instead).
 */
export function openArkMenu(): boolean {
    return opener?.() ?? false;
}

/** Rendered by the /ark page: its band's content, in the menu while the page is up. */
export function ArkMenuFill(props: ArkMenuState) {
    const {title, howHref, how, figures} = props;
    const key = JSON.stringify(props);
    useEffect(() => {
        setArkMenu({title, howHref, how, figures});
        return () => setArkMenu(null);
        // (The props as one value: a new render with the same figures is no change.)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);
    return null;
}

function ArkMenuBody({state, onPick}: {state: ArkMenuState; onPick?: () => void}) {
    return (
        <>
            <p className="font-display text-[17px] font-extrabold leading-tight text-white">{state.title}</p>
            {state.figures ? (
                <dl className="mt-2 flex items-start gap-5" data-testid="ark-menu-figures">
                    {state.figures.map((figure) => (
                        <div key={figure.label} className="flex flex-col-reverse items-start">
                            <dt className="text-[10.5px] font-semibold uppercase leading-4 tracking-[0.12em] text-ink-400">{figure.label}</dt>
                            <dd className="font-display text-[16px] font-extrabold leading-5 tabular-nums text-white">{figure.value}</dd>
                        </div>
                    ))}
                </dl>
            ) : null}
            <Link href={state.howHref} onClick={onPick} className="mt-2 inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap font-sans text-[13px] font-bold text-primary-300 transition-colors hover:text-primary-200">
                {state.how}
                <span aria-hidden="true" className="[[dir=rtl]_&]:rotate-180">→</span>
            </Link>
        </>
    );
}

/** The phone's drawer: the Ark section first, over the site's links. */
export function HeaderArkSection() {
    const state = useArkMenu();
    const {setOpen} = useHeaderMenu();
    if (!state) return null;
    return (
        <section data-testid="ark-menu-section" className="border-b border-line-300 py-3">
            <ArkMenuBody state={state} onPick={() => setOpen(false)} />
        </section>
    );
}

/** From xl up (no drawer there): one small button beside the language switch; its panel holds the same section. */
export function HeaderArkButton() {
    const state = useArkMenu();
    const [open, setOpen] = useState(false);
    const box = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
        if (!open) return;
        const outside = (event: PointerEvent) => {
            if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
        };
        const escape = (event: KeyboardEvent) => {
            if (event.key === "Escape") setOpen(false);
        };
        document.addEventListener("pointerdown", outside);
        document.addEventListener("keydown", escape);
        return () => {
            document.removeEventListener("pointerdown", outside);
            document.removeEventListener("keydown", escape);
        };
    }, [open]);
    useEffect(() => {
        const open = () => {
            if (!box.current || box.current.offsetParent === null) return false;
            setOpen(true);
            // (The keyboard follows: the More menu that asked has closed.)
            box.current.querySelector("button")?.focus();
            return true;
        };
        opener = open;
        return () => {
            if (opener === open) opener = null;
        };
    }, []);
    if (!state) return null;
    return (
        <div ref={box} className="relative hidden xl:block">
            <button
                type="button"
                onClick={() => setOpen((now) => !now)}
                aria-expanded={open}
                aria-label={state.title}
                title={state.title}
                data-testid="ark-menu-button"
                className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-400 ${open ? "border-primary-400 text-white" : "border-line-100 text-ink-200 hover:border-primary-400 hover:text-white"}`}
            >
                <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true">
                    <circle cx="10" cy="10" r="7.5" />
                    <path d="M10 9v4.5M10 6.4v.1" />
                </svg>
            </button>
            {open ? (
                // (Opaque: a nested backdrop blur ghosts the page through a header panel.)
                <div data-testid="ark-menu-panel" className="absolute end-0 top-[calc(100%+0.75rem)] z-50 w-[19rem] border border-line-200 bg-canvas-950 p-4 font-normal shadow-[0_18px_40px_-12px_rgba(0,0,0,0.8)]">
                    <ArkMenuBody state={state} onPick={() => setOpen(false)} />
                </div>
            ) : null}
        </div>
    );
}
