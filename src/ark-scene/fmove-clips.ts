/**
 * ANIM-PORT: the Roblox game's authored attack moves on the web rigs (`fmove-clips.json` beside the v3 rig set, made by
 * AnimalDex scripts/talking-models/rig/fmoves_ship.py from the game's F-move clips, picture-checked on the web's own skin
 * by fmoves_review.py; the format is that of `power-clips.json`, FORMAT.md, with `set` and `kinds`). A cow's backward
 * kick and a buffalo's horn hook at a threat, a stag's antler push and a stallion's rearing strike in a contest, a
 * python's coil strike and a monitor's tail whip, a crocodile's death roll with its catch.
 *
 * Behind the scene switch (`fmove-pick.ts` arkFmovesOn, default ON since 2026-12-19, `?fmoves=0` turns it off): the scene imports this only when it is on. Lazy:
 * the list when an attack beat is first played near the camera, then a species' bin on its first such beat. Appended to
 * the rig (`RigLibrary.addFmoveClips`) only on the very rig file the clips were converted for (its set and version, the
 * same bones); otherwise, and while anything is missing, the beat plays as today.
 */

import type {RigClip} from "@/ark-scene/rig-clips";
import type {ArkPowerClipRigs} from "@/ark-scene/power-clips";
import {FMOVE_KINDS, type FmoveKind, type FmoveUse} from "@/ark-scene/fmove-pick";

export type ArkFmoveClipSpec = RigClip & {name: string; row: number; rows: number; kinds: FmoveKind[]; base?: string; flight?: boolean};
export type ArkFmoveClipSpecies = {set: 3 | 6; rig: string; file: string; bones: number; rows: number; clips: ArkFmoveClipSpec[]};

/** Reads `fmove-clips.json` (as `power-clips.json`: unknown keys ignored, a malformed clip or species left out). */
export function decodeFmoveClips(raw: unknown): Map<string, ArkFmoveClipSpecies> | null {
    const root = raw as {kind?: unknown; version?: unknown; species?: Record<string, unknown>} | null;
    if (!root || root.kind !== "ark-fmove-clips" || root.version !== 1 || !root.species || typeof root.species !== "object") return null;
    const out = new Map<string, ArkFmoveClipSpecies>();
    for (const [slug, value] of Object.entries(root.species)) {
        const s = value as Record<string, unknown> | null;
        if (!s || typeof s.rig !== "string" || typeof s.file !== "string" || !/^[0-9a-f]{12}\.fmove\.bin$/.test(s.file)) continue;
        const set = Number(s.set ?? 3);
        if (set !== 3 && set !== 6) continue;
        const bones = Number(s.bones);
        const rows = Number(s.rows);
        if (!Number.isInteger(bones) || bones < 1 || !Number.isInteger(rows) || rows < 2) continue;
        const clips: ArkFmoveClipSpec[] = [];
        for (const c of Array.isArray(s.fmove_clips) ? (s.fmove_clips as Array<Record<string, unknown>>) : []) {
            // (Only namespaced names: an overlay clip never shadows a rig's, a Power's or a drive-off's.)
            if (!c || typeof c.name !== "string" || !/^fm_[A-Za-z_]+$/.test(c.name) || (c.file !== undefined && c.file !== s.file)) continue;
            const row = Number(c.row);
            const clipRows = Number(c.rows);
            const seconds = Number(c.duration);
            if (!Number.isInteger(row) || row < 0 || !Number.isInteger(clipRows) || clipRows < 2 || row + clipRows > rows || !(seconds > 0)) continue;
            const kinds = (Array.isArray(c.kinds) ? c.kinds : []).filter((k): k is FmoveKind => FMOVE_KINDS.includes(k as FmoveKind));
            if (!kinds.length) continue;
            clips.push({...(c as object), name: c.name, row, rows: clipRows, seconds, frames: Number(c.frames) || clipRows - 1, loop: c.loop === true, flight: c.flight === true, kinds} as ArkFmoveClipSpec);
        }
        if (clips.length) out.set(slug, {set, rig: s.rig, file: s.file, bones, rows, clips});
    }
    return out;
}

export type ArkFmoveClips = {
    /** The species' moves for a beat now on its rig (asking for what is missing), else null: the beat as today. */
    usesFor: (slug: string, kind: FmoveKind) => FmoveUse[] | null;
    dispose: () => void;
};

export type ArkFmoveClipRigs = Omit<ArkPowerClipRigs, "add"> & {add: (slug: string, set: 3 | 6, rig: string, bin: ArrayBuffer, clips: ArkFmoveClipSpec[]) => boolean};

export function createArkFmoveClips(rigs: ArkFmoveClipRigs): ArkFmoveClips {
    let list: Map<string, ArkFmoveClipSpecies> | null = null;
    let listing = false;
    const abort = new AbortController();
    // (Per species: a bin asked for, added, or given up on; and the moves added.)
    const state = new Map<string, "loading" | "added" | "off">();
    const added = new Map<string, FmoveUse[]>();
    let disposed = false;

    const fetchList = () => {
        if (listing || !rigs.base) return;
        listing = true;
        fetch(`${rigs.base}/fmove-clips.json`, {signal: abort.signal})
            .then((response) => (response.ok ? response.json() : null))
            .then((raw) => {
                if (!disposed) list = decodeFmoveClips(raw) ?? new Map();
            })
            .catch(() => {
                if (!disposed) list = new Map();
            });
    };

    const fetchBin = (slug: string, spec: ArkFmoveClipSpecies) => {
        state.set(slug, "loading");
        fetch(`${rigs.base}/${encodeURIComponent(slug)}/${spec.file}`, {signal: abort.signal})
            .then((response) => (response.ok ? response.arrayBuffer() : null))
            .then((bin) => {
                if (disposed) return;
                const rig = rigs.loaded(slug);
                // (A move that shows a bird's wing cards plays only where its flight clips may: as flap does.)
                const clips = spec.clips.filter((clip) => !clip.flight || rigs.flight(slug));
                if (!bin || !rig || bin.byteLength !== spec.rows * spec.bones * 24 || !clips.length || !rigs.add(slug, spec.set, spec.rig, bin, clips)) {
                    // (A rig let go before its bin came is asked again on its next beat.)
                    if (rig) state.set(slug, "off");
                    else state.delete(slug);
                    return;
                }
                state.set(slug, "added");
                added.set(slug, clips.map((clip) => ({name: clip.name, seconds: clip.seconds, loop: clip.loop === true, kinds: clip.kinds})));
            })
            .catch(() => {
                if (!disposed) state.set(slug, "off");
            });
    };

    return {
        usesFor: (slug, kind) => {
            if (!rigs.base) return null;
            if (!list) {
                fetchList();
                return null;
            }
            const spec = list.get(slug);
            if (!spec || !spec.clips.some((clip) => clip.kinds.includes(kind))) return null;
            const rig = rigs.loaded(slug);
            if (!rig) {
                rigs.request(slug);
                return null;
            }
            // (Converted for another rig file: the rows would bend the wrong bones. The beat as today until they are made again.)
            if (rig.set !== spec.set || rig.version !== spec.rig || rig.bones !== spec.bones) return null;
            const have = added.get(slug);
            if (have && have.length && rig.has(have[0].name)) {
                const uses = have.filter((use) => use.kinds.includes(kind));
                return uses.length ? uses : null;
            }
            // (The rig was let go and loaded again without them: add them again.)
            if (have) {
                added.delete(slug);
                state.delete(slug);
            }
            if (!state.has(slug)) fetchBin(slug, spec);
            return null;
        },
        dispose: () => {
            disposed = true;
            abort.abort();
            state.clear();
            added.clear();
            list = null;
        }
    };
}
