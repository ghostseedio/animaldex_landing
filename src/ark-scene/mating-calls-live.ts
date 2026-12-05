/**
 * MATING ACTS, the sound in the scene (lane CALLS, coordinator 70, 12-05): the acts under way (`LiveMatings.plans`) and
 * the kind's rule (`ark-mating-sounds.ts`: who calls, in which part) give each act its calls once; each is handed to
 * the call player (`ArkLiveliness.heardCalls`) at its moment, as a courtship call from the caller's own bank. A call
 * carries the seconds left in its part (`within`), so a bout never runs past it: an act's sounds stay inside the act.
 *
 * Pure apart from its memory of what each act has played (a call is never played twice, nor late: a moment missed by
 * more than `LATE_S`, the tab hidden or the act joined part-way, is skipped).
 */
import type {ArkContextCall} from "@/lib/ark-call-context";
import {matingCalls, matingSoundRule, type MatingPart} from "@/lib/ark-mating-sounds";

type Body = Parameters<typeof matingSoundRule>[1];

/** What the scene knows of a caller's kind: its slug, body class and whether a courtship call is cited for it. */
export type MatingCallKind = {slug: string; body: Body; courtship: boolean};

/** One act under way (`LiveMatings.plans`): its ids, its start (epoch s) and its parts in seconds from the start. */
export type MatingCallAct = {key: string; a: string; b: string; t0: number; male: string; plan: Record<MatingPart, readonly [number, number]>};

/** How late (s) a call may still start. */
export const LATE_S = 0.5;
/** How pressing a mating call is (`contextBout`: a little closer together than a calm courtship call). */
const URGENCY = 0.3;

type Planned = {span: string; calls: Array<{at: number; id: string; end: number}>; next: number};

function seedOf(key: string): number {
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
    return (h >>> 0) / 4294967296;
}

export class MatingCallClock {
    private acts = new Map<string, Planned>();

    /** The calls to start now (each once), for the acts under way at `epoch` (s). */
    due(acts: ReadonlyArray<MatingCallAct>, epoch: number, kindOf: (id: string) => MatingCallKind | null): Array<{id: string} & ArkContextCall> {
        const out: Array<{id: string} & ArkContextCall> = [];
        const seen = new Set<string>();
        for (const act of acts) {
            seen.add(act.key);
            const span = `${act.t0}|${act.plan.approach}|${act.plan.act}|${act.plan.after}`;
            let planned = this.acts.get(act.key);
            if (!planned || planned.span !== span) {
                planned = {span, calls: [], next: 0};
                this.acts.set(act.key, planned);
                const kind = kindOf(act.male);
                const rule = kind ? matingSoundRule(kind.slug, kind.body, true, kind.courtship) : null;
                if (rule) {
                    const caller = rule.who === "male" ? act.male : act.male === act.a ? act.b : act.a;
                    const end = act.t0 + act.plan[rule.part][1];
                    for (const c of matingCalls(act.plan, rule, seedOf(act.key))) planned.calls.push({at: act.t0 + c.at, id: caller, end});
                }
                // (Joined part-way: the calls already past are not played.)
                while (planned.next < planned.calls.length && planned.calls[planned.next].at < epoch - LATE_S) planned.next++;
            }
            while (planned.next < planned.calls.length && planned.calls[planned.next].at <= epoch) {
                const c = planned.calls[planned.next++];
                if (epoch - c.at > LATE_S || c.end - epoch <= 0) continue;
                out.push({id: c.id, type: "courtship", urgency: URGENCY, within: c.end - epoch});
            }
        }
        this.acts.forEach((_, key) => {
            if (!seen.has(key)) this.acts.delete(key);
        });
        return out;
    }

    clear() {
        this.acts.clear();
    }

    get size(): number {
        return this.acts.size;
    }
}
