"use client";

import {useEffect, useRef, useSyncExternalStore} from "react";
import Link from "@/app/[locale]/_components/link";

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

function ArkMenuBody({state}: {state: ArkMenuState}) {
    return (
        <>
            <p className="text-[1.0625rem] font-semibold leading-6 text-white">{state.title}</p>
            {state.figures ? (
                <dl className="mt-2 flex items-start gap-5" data-testid="ark-menu-figures">
                    {state.figures.map((figure) => (
                        <div key={figure.label} className="flex flex-col-reverse items-start">
                            <dt className="text-[0.8125rem] font-medium leading-5 text-ink-300">{figure.label}</dt>
                            <dd className="text-[1.0625rem] font-semibold leading-6 tabular-nums text-white">{figure.value}</dd>
                        </div>
                    ))}
                </dl>
            ) : null}
            <Link href={state.howHref} className="mt-1 inline-flex min-h-[2.75rem] items-center gap-1.5 whitespace-nowrap text-[0.9375rem] font-semibold text-primary-200 hover:text-primary-300">
                {state.how}
                <span aria-hidden="true" className="[[dir=rtl]_&]:rotate-180">→</span>
            </Link>
        </>
    );
}

/** The phone's drawer: the Ark section first, over the site's links. */
export function HeaderArkSection() {
    const state = useArkMenu();
    if (!state) return null;
    return (
        <section data-testid="ark-menu-section" className="border-t border-white/10 pt-3">
            <ArkMenuBody state={state} />
        </section>
    );
}

/** From xl up (no drawer there): one small button beside the language switch; its panel (the browser's popover) holds the same section. */
export function HeaderArkButton() {
    const state = useArkMenu();
    const box = useRef<HTMLDivElement | null>(null);
    const panel = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
        const open = () => {
            if (!box.current || box.current.offsetParent === null) return false;
            if (!panel.current?.showPopover) return false;
            if (!panel.current.matches(":popover-open")) panel.current.showPopover();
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
        <div ref={box} className="pop-box hidden xl:block">
            <button type="button" popovertarget="ark-menu" aria-label={state.title} title={state.title} data-testid="ark-menu-button" className="btn-icon">
                <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true">
                    <circle cx="10" cy="10" r="7.5" />
                    <path d="M10 9v4.5M10 6.4v.1" />
                </svg>
            </button>
            <div ref={panel} id="ark-menu" popover="auto" data-testid="ark-menu-panel" className="pop w-[19rem] p-4 pb-2 font-sans font-normal" onClick={(event) => {
                if ((event.target as Element).closest("a")) event.currentTarget.hidePopover?.();
            }}>
                <ArkMenuBody state={state} />
            </div>
        </div>
    );
}
