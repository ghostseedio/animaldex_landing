"use client";

/**
 * GUIDE-MERGE (owner 2026-12-19; ~/AnimalDex-work/guide-merge/SPEC.md): the one bar while guiding, live or practice alike, over the
 * Ark at the bottom left (clear of the act buttons and the touch stick on the right, and of the steering card at the top left).
 *
 *     ● Guiding Luna   [Practice · doesn't count ◯]   [Stop guiding]
 *
 * - The toggle switches the same animal between live (its person steers it on the shared Ark) and practice (a local run: nothing
 *   counts). Someone else's animal (a newcomer's trial) is practice only: the toggle is on and locked, with why.
 * - Practising its lesson is one option inside practice: the card's old "Practise it" block (`ark-card-practise.tsx`), only for the
 *   owner's own animal while the server's `step_skill` is on.
 * - A peril (escape): the bar is ringed in the danger colour and says so.
 * - A typed order of the guided animal: "Doing your order" while the Ark acts it, then guiding resumes ("Back to you").
 * - The live log (the same corner) stands ON the bar, never under it (WEB-ARK-BAR, owner 2026-12-21: "this is blocking the logs"):
 *   the bar measures itself and tells the world (`--ark-guide-h`, `--ark-guide-side`; `ark-scene/live/log-view.ts` reads them), at
 *   every width; the bar itself keeps clear of the screen's foot (safe area, the embed's `--ark-inset-bottom`) and of an open card.
 *
 * Lazy: loaded only when guiding starts, never with the Ark page's first JavaScript.
 */

import {useEffect, useRef} from "react";
import Link from "@/app/[locale]/_components/link";
import ArkCardPractise from "@/app/[locale]/(composited)/ark/ark-card-practise";
import type {ArkStepSkill} from "@/lib/ark-life";
import type {ArkWords} from "@/lib/ark-words";
import {ARK_GUIDE_DANGER, ARK_GUIDE_ENGLISH, arkGuideWords, type ArkGuideWords} from "@/lib/ark-guide-words";
import {ARK_GUIDE_BAR_BOTTOM, ARK_GUIDE_BAR_EVENT, ARK_GUIDE_HEIGHT_VAR, ARK_GUIDE_LOG_GAP, ARK_GUIDE_SIDE, ARK_GUIDE_SIDE_VAR} from "@/lib/ark-guide-bar-layout";

export type ArkGuideBarProps = {
    name: string;
    mode: "live" | "practice" | "escape";
    /** Its owner's (live is possible); false: someone else's, practice only. */
    own: boolean;
    /** Live is offered for this animal now (its owner's, the room reachable, control on). */
    canLive: boolean;
    /** A typed order is being acted: guiding waits. */
    waiting: boolean;
    /** "Back to you" for a moment after an order. */
    back: boolean;
    words?: Partial<ArkGuideWords> | null;
    lifeWords?: ArkWords["life"]["practise"];
    /** Practise its lesson (practice only, its owner's, `step_skill` on): its line and "Practise it" to its chat. */
    stepSkill?: ArkStepSkill | null;
    slug?: string | null;
    onPractise?: (() => void) | null;
    onPractice: (on: boolean) => void;
    onStop: () => void;
};

export default function ArkGuideBar({name, mode, own, canLive, waiting, back, words, lifeWords, stepSkill = null, slug = null, onPractise = null, onPractice, onStop}: ArkGuideBarProps) {
    const w = arkGuideWords(words);
    const practice = mode === "practice";
    const escape = mode === "escape";
    // (Someone else's animal, or live not offered now: practice is all there is, so the toggle is on and cannot be turned off.)
    const locked = practice && (!own || !canLive);
    const title = w.guiding.replace("{name}", () => name);
    const root = useRef<HTMLDivElement | null>(null);
    // The world is the bar's parent: its height (with a gap) and the width it leaves are published there for the live log.
    useEffect(() => {
        const node = root.current;
        const world = node?.parentElement;
        if (!node || !world) return;
        const view = node.ownerDocument.defaultView;
        const publish = () => {
            const height = Math.ceil(node.getBoundingClientRect().height);
            const next = `${height + ARK_GUIDE_LOG_GAP}px`;
            if (world.style.getPropertyValue(ARK_GUIDE_HEIGHT_VAR) === next) return;
            world.style.setProperty(ARK_GUIDE_HEIGHT_VAR, next);
            view?.dispatchEvent(new Event(ARK_GUIDE_BAR_EVENT));
        };
        world.style.setProperty(ARK_GUIDE_SIDE_VAR, ARK_GUIDE_SIDE);
        publish();
        const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(publish);
        observer?.observe(node);
        return () => {
            observer?.disconnect();
            world.style.removeProperty(ARK_GUIDE_HEIGHT_VAR);
            world.style.removeProperty(ARK_GUIDE_SIDE_VAR);
            view?.dispatchEvent(new Event(ARK_GUIDE_BAR_EVENT));
        };
    }, []);
    return (
        <div ref={root} style={{bottom: ARK_GUIDE_BAR_BOTTOM}} className="pointer-events-none absolute left-3 z-40 flex max-w-[min(30rem,calc(100%-11rem))] flex-col items-start gap-2" data-testid="ark-guide-bar" data-mode={mode} data-waiting={waiting ? "" : undefined}>
            {practice && own && stepSkill && !waiting ? (
                <div className="pointer-events-auto w-[min(22rem,100%)] bg-black/70 text-white backdrop-blur-md" data-testid="ark-guide-practise">
                    <ArkCardPractise name={name} stepSkill={stepSkill} words={lifeWords} href={slug ? `/talk/${slug}` : null} link={Link} onOpen={onPractise} />
                </div>
            ) : null}
            <div
                className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl bg-black/65 px-3 py-2 text-white backdrop-blur-md"
                style={escape ? {boxShadow: `0 0 0 2px ${ARK_GUIDE_DANGER}, 0 0 18px ${ARK_GUIDE_DANGER}66`} : undefined}
                role="group"
                aria-label={title}
            >
                <span className="flex min-w-0 items-center gap-2">
                    <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${waiting ? "animate-pulse bg-sky-300" : escape ? "animate-pulse" : practice ? "bg-amber-300" : "bg-primary-400"}`} style={escape && !waiting ? {backgroundColor: ARK_GUIDE_DANGER} : undefined} />
                    <span className="truncate text-[13.5px] font-bold">{title}</span>
                </span>
                {waiting ? (
                    <span className="text-[12.5px] font-semibold text-sky-200" role="status" aria-live="polite" data-testid="ark-guide-waiting">{w.order}…</span>
                ) : back ? (
                    <span className="text-[12.5px] font-semibold text-primary-200" role="status" aria-live="polite">{w.back}</span>
                ) : escape ? (
                    <span className="text-[12.5px] font-semibold" style={{color: ARK_GUIDE_DANGER}}>{w.danger}</span>
                ) : null}
                <button
                    type="button"
                    role="switch"
                    aria-checked={practice}
                    disabled={locked || waiting}
                    onClick={() => onPractice(!practice)}
                    title={locked && !own ? w.othersOnly : w.practice}
                    data-testid="ark-guide-practice"
                    className="flex h-8 items-center gap-2 rounded-full border border-white/20 px-2.5 text-[12px] font-semibold text-white/90 transition-colors hover:border-white/40 disabled:cursor-default disabled:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                >
                    <span aria-hidden="true" className={`relative h-4 w-7 rounded-full transition-colors ${practice ? "bg-amber-300" : "bg-white/25"}`}>
                        <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-all motion-reduce:transition-none ${practice ? "left-3.5" : "left-0.5"}`} />
                    </span>
                    {locked && !own ? w.othersOnly : w.practice}
                </button>
                <button type="button" onClick={onStop} data-testid="ark-guide-stop" className="flex h-8 items-center rounded-full bg-white/15 px-3 text-[12px] font-bold text-white hover:bg-white/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
                    {w.stop}
                </button>
            </div>
        </div>
    );
}

export {ARK_GUIDE_ENGLISH};
