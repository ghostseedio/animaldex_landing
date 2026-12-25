/**
 * The way back with a Trial: a dead Ark animal returns free once a Trial is finished (`ark_trial_way_back_v1`, then
 * `ark_revive_with_trial_v1`, both as the reader through `/api/app/ark/revive`). The server says where it stands, with every word;
 * anything it does not say in full draws nothing. Framework-free, so each state is tested.
 */

import {decodeArkCaptureLife, isArkLifeId, type ArkCaptureLife} from "@/lib/ark-capture-lives";
import {stepFrequency, stepUuid, type StepFrequency} from "@/lib/your-step";

export type ArkWayBackTrial = {speciesProfileId: string; frequency: StepFrequency};

export type ArkWayBack =
    /** Switched off, not gone, unknown, or not said in full: the bar as it is. */
    | {kind: "none"}
    /** A Trial can be taken: the button and the line under it. */
    | {kind: "button"; button: string; note: string; trial: ArkWayBackTrial}
    /** Its Trial is open: the step's card in the chat carries on. */
    | {kind: "open"; stepId: string}
    /** The Trial is finished: it comes back now, saying this. */
    | {kind: "ready"; said: string};

const NONE: ArkWayBack = {kind: "none"};
const words = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** The function's answer (its row, or a one-row table), read strictly. */
export function decodeArkWayBack(raw: unknown): ArkWayBack {
    const value = Array.isArray(raw) ? raw[0] : raw;
    const row = value && typeof value === "object" ? value as Record<string, unknown> : null;
    if (!row) return NONE;
    if (row.state === "ready") return words(row.said) ? {kind: "ready", said: words(row.said)} : NONE;
    if (row.state !== "needs_trial" && row.state !== "trial_open") return NONE;
    const stepId = row.state === "trial_open" ? stepUuid(row.step_id) : null;
    if (stepId) return {kind: "open", stepId};
    const trial = row.trial && typeof row.trial === "object" ? row.trial as Record<string, unknown> : {};
    const speciesProfileId = stepUuid(trial.species_profile_id);
    const frequency = stepFrequency(trial.frequency);
    if (!words(row.button) || !words(row.note) || !speciesProfileId || !frequency) return NONE;
    return {kind: "button", button: words(row.button), note: words(row.note), trial: {speciesProfileId, frequency}};
}

const TRIAL_CODES = ["not_gone", "needs_trial", "not_revivable", "not_yours", "off"] as const;
export type ArkTrialReviveCode = (typeof TRIAL_CODES)[number] | "failed";

/** The error a revive with a Trial names, else failed. */
export function arkTrialReviveCode(message: unknown): ArkTrialReviveCode {
    const named = words(message).toLowerCase().split(/[^a-z_]+/);
    return TRIAL_CODES.find((code) => named.includes(code)) ?? "failed";
}

/** Revives on their way, by card: the chat's bar and the sheet's never both ask. */
const reviving = new Set<string>();

type ReaderOptions = {
    captureId: string;
    onChange: (way: ArkWayBack) => void;
    /** It is back: the card's new row, and what the animal says. */
    onBack: (life: ArkCaptureLife | null, said: string) => void;
    fetcher?: typeof fetch;
};

/** Reads the way back for one bar, and brings the animal back when it is ready: once, never tried again by itself. */
export function createArkWayBackReader(options: ReaderOptions): {read: () => Promise<void>; close: () => void} {
    const {captureId, onChange, onBack} = options;
    const fetcher: typeof fetch = options.fetcher ?? ((input, init) => fetch(input, init));
    let closed = false;
    let tried = false;
    let turn = 0;

    const look = async (): Promise<ArkWayBack> => {
        try {
            const response = await fetcher(`/api/app/ark/revive?captureId=${encodeURIComponent(captureId)}`, {credentials: "same-origin", cache: "no-store"});
            const body = response.ok ? await response.json() as {ok?: boolean; way?: unknown} : null;
            return body?.ok === true ? decodeArkWayBack(body.way) : NONE;
        } catch {
            return NONE;
        }
    };

    const read = async (): Promise<void> => {
        if (closed) return;
        turn += 1;
        const mine = turn;
        const way = await look();
        // (A later read has the say.)
        if (closed || mine !== turn) return;
        if (way.kind !== "ready") return onChange(way);
        onChange(NONE);
        if (tried || reviving.has(captureId)) return;
        tried = true;
        reviving.add(captureId);
        let back = false;
        try {
            const response = await fetcher("/api/app/ark/revive", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({captureId, with: "trial"})
            });
            const body = await response.json().catch(() => null) as {ok?: boolean; life?: unknown} | null;
            if (response.ok && body?.ok === true) {
                back = true;
                // (Also when the bar has gone meanwhile: it is back, and what it says is said.)
                onBack(decodeArkCaptureLife(body.life), way.said);
            }
        } catch {
            // Read again below.
        } finally {
            reviving.delete(captureId);
        }
        if (!back) await read();
    };

    return {
        read,
        close: () => {
            closed = true;
        }
    };
}

// MARK: From one place on the page to another

type WayBackEvent = {captureId: string; taken: boolean};
const READ_AGAIN = "animaldex:ark-way-back";
const TAKE = "animaldex:ark-way-back-take";

const same = (left: string, right: string) => left.toLowerCase() === right.toLowerCase();
function listen(name: string, captureId: string, run: (detail: WayBackEvent) => void): () => void {
    const heard = (event: Event) => {
        const detail = (event as CustomEvent<WayBackEvent>).detail;
        if (detail && same(detail.captureId, captureId)) run(detail);
    };
    window.addEventListener(name, heard);
    return () => window.removeEventListener(name, heard);
}

/** A Trial with this animal was answered: its bars read the way back again. */
export function noteArkWayBack(captureId: string | null | undefined): void {
    if (typeof window === "undefined" || !isArkLifeId(captureId)) return;
    window.dispatchEvent(new CustomEvent<WayBackEvent>(READ_AGAIN, {detail: {captureId, taken: false}}));
}
export const onArkWayBack = (captureId: string, run: () => void) => listen(READ_AGAIN, captureId, run);

/** The button was pressed outside the chat: true when this animal's chat is open and takes it. */
export function takeArkWayBackInChat(captureId: string): boolean {
    const detail: WayBackEvent = {captureId, taken: false};
    window.dispatchEvent(new CustomEvent<WayBackEvent>(TAKE, {detail}));
    return detail.taken;
}
export const onTakeArkWayBack = (captureId: string, run: () => void) => listen(TAKE, captureId, (detail) => {
    detail.taken = true;
    run();
});
