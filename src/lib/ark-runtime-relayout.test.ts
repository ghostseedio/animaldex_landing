/**
 * PERF-WEB FRAME-1: a new live budget's relayout waits for its resting answers (`runtime/relayout-wait.ts`). The wait
 * asks exactly what the relayout would, a few milliseconds a frame, never while the reader steers, and lays out once
 * nothing is missing: the relayout then asks nothing more and puts the same animals outside as the cold one did.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {ArkRelayoutWait, RELAYOUT_ASK_MS, RELAYOUT_REST_S, type RelayoutQuestion} from "@/ark-scene/runtime/relayout-wait";
import {ARK_LIVE_BUDGET, arkHash, arkOutside, arkRestingAsks, arkWithinCapacity, type ArkLiveCandidate} from "@/ark-scene/live-budget";

type Candidate = ArkLiveCandidate & {zone: string};

/**
 * A crowded Ark: more kinds than the low budget, a zone over its capacity (rule E), the town's held animals pinned on
 * the higher tiers (the town has no capacity of its own); a third resting at their roost, a few asks long (a cold trip).
 */
function crowdedArk() {
    const candidates: Candidate[] = Array.from({length: 1500}, (_, i) => ({id: `a${String(i).padStart(4, "0")}`, group: `kind${i % 450}`, zone: i % 5 === 0 ? "town" : ["forest", "coast", "open_land"][i % 3]}));
    const capacity = (zone: string) => (zone === "forest" ? 220 : null);
    const held = new Set(candidates.filter((c, i) => c.zone === "town" && i % 2 === 0).map((c) => c.id));
    const resting = (id: string) => arkHash(`rest:${id}`) % 3 === 0;
    const cost = (id: string) => (arkHash(`cost:${id}`) % 40 === 0 ? 45 : 0.7);
    return {candidates, capacity, held, resting, cost};
}

const EPOCH = 1_796_018_601;
const none = new Set<string>();

/** The relayout at the low budget (no held pins on the low tier), with each answer from `answer`. */
function layOut(ark: ReturnType<typeof crowdedArk>, answer: (id: string) => boolean): Set<string> {
    const oracle = (c: ArkLiveCandidate) => answer(c.id);
    return arkOutside(arkWithinCapacity(ark.candidates, ark.capacity, EPOCH, none, oracle), ARK_LIVE_BUDGET.low, EPOCH, none, oracle);
}

test("relayout wait: a new budget's answers are asked a few ms a frame, then the relayout asks nothing and lays out the cold one's animals", () => {
    const ark = crowdedArk();
    // Main today: the drop's relayout asks every answer it needs in its one frame.
    const coldAsked = new Map<string, boolean>();
    const cold = layOut(ark, (id) => {
        if (!coldAsked.has(id)) coldAsked.set(id, ark.resting(id));
        return coldAsked.get(id)!;
    });
    const coldMs = Array.from(coldAsked.keys()).reduce((sum, id) => sum + ark.cost(id), 0);
    assert.ok(coldAsked.size > 50, `${coldAsked.size} asks`);

    // The fix: the layout drawn is the medium tier's (the town's held animals pinned); its answers asked for the low budget.
    const memo = new Map<string, boolean>();
    let clock = 0;
    const question: RelayoutQuestion = {
        asks: () => arkRestingAsks(ark.candidates, ARK_LIVE_BUDGET.low, EPOCH, ark.held, ark.capacity, (id) => memo.get(id), true),
        ask: (id) => {
            memo.set(id, ark.resting(id));
            clock += ark.cost(id);
        }
    };
    const wait = new ArkRelayoutWait();
    const worstAsk = Math.max(...ark.candidates.map((c) => ark.cost(c.id)));
    let frames = 0;
    let worstFrame = 0;
    for (;;) {
        // (Each frame's clock from 0: what it spent asking.)
        clock = 0;
        const held = wait.step("5986728|low", false, 1 / 30, question, () => clock);
        worstFrame = Math.max(worstFrame, clock);
        if (!held) break;
        frames++;
        assert.ok(frames < 1000, "the wait ends");
    }
    assert.equal(wait.waiting, false);
    assert.ok(frames >= 2, `spread over ${frames} frames`);
    // (A frame asks for up to its share and may run one ask over it, never two.)
    assert.ok(worstFrame < RELAYOUT_ASK_MS + worstAsk + 1e-9, `worst frame ${worstFrame} ms`);
    assert.ok(worstFrame < coldMs, `worst frame ${worstFrame} ms, the cold relayout ${coldMs} ms`);
    // The same answers asked, no more: and the relayout then asks nothing it does not know, and lays out the same set.
    assert.deepEqual(Array.from(memo.keys()).sort(), Array.from(coldAsked.keys()).sort());
    const warm = layOut(ark, (id) => {
        const known = memo.get(id);
        if (known === undefined) throw new Error(`the relayout asked about ${id}, not worked out ahead`);
        return known;
    });
    assert.deepEqual(Array.from(warm).sort(), Array.from(cold).sort());
});

test("resting asks in rounds: rule E's first ask exactly the rotation's own; over a crowded zone's guess, more", () => {
    const ark = crowdedArk();
    const rotation = new Set<string>();
    layOut(ark, (id) => {
        rotation.add(id);
        return ark.resting(id);
    });
    const rounds = (zonesFirst: boolean) => {
        const memo = new Map<string, boolean>();
        let count = 0;
        for (;;) {
            const next = arkRestingAsks(ark.candidates, ARK_LIVE_BUDGET.low, EPOCH, ark.held, ark.capacity, (id) => memo.get(id), zonesFirst);
            if (!next.length) break;
            count++;
            for (const id of next) memo.set(id, ark.resting(id));
        }
        return {asked: new Set(memo.keys()), count};
    };
    const first = rounds(true);
    assert.deepEqual(Array.from(first.asked).sort(), Array.from(rotation).sort());
    // (Without it, a round's budget questions over a zone whose keepers are still guessed: answers the rotation never needs.)
    const mixed = rounds(false);
    assert.ok(mixed.asked.size > rotation.size, `${mixed.asked.size} asked, the rotation ${rotation.size}`);
    for (const id of Array.from(rotation)) assert.ok(mixed.asked.has(id));
    // One round, as the next step's warm-up asks it, is the same either way while no zone is crowded.
    const open = {...ark, capacity: () => null};
    const memo = () => undefined;
    assert.deepEqual(arkRestingAsks(open.candidates, ARK_LIVE_BUDGET.low, EPOCH, ark.held, open.capacity, memo, true), arkRestingAsks(open.candidates, ARK_LIVE_BUDGET.low, EPOCH, ark.held, open.capacity, memo));
});

test("relayout wait: an animal with no place in a crowded zone (asked, never known) does not end the wait before the budget's questions", () => {
    const ark = crowdedArk();
    // (Some of the crowded forest's: `restingForStep` remembers nothing without a place; `restingFor` answers "not resting".)
    const ghosts = new Set(ark.candidates.filter((c, i) => c.zone === "forest" && i % 7 === 0).map((c) => c.id));
    const truth = (id: string) => (ghosts.has(id) ? false : ark.resting(id));
    const rotation = new Set<string>();
    const cold = layOut(ark, (id) => {
        rotation.add(id);
        return truth(id);
    });
    assert.ok(Array.from(rotation).some((id) => ghosts.has(id)), "rule E asks about some");
    const memo = new Map<string, boolean>();
    const question: RelayoutQuestion = {
        asks: (tried) => arkRestingAsks(ark.candidates, ARK_LIVE_BUDGET.low, EPOCH, ark.held, ark.capacity, (id) => memo.get(id) ?? (tried.has(id) ? false : undefined), true),
        ask: (id) => {
            if (!ghosts.has(id)) memo.set(id, ark.resting(id));
        }
    };
    const wait = new ArkRelayoutWait();
    let frames = 0;
    // (A slow clock: 1 ms an ask, a few asks a frame.)
    let clock = 0;
    while (wait.step("6|low", false, 1 / 30, question, () => (clock += 1))) assert.ok(++frames < 2000, "the wait ends");
    const extra = new Set<string>();
    const warm = layOut(ark, (id) => {
        const known = memo.get(id);
        if (known !== undefined) return known;
        assert.ok(ghosts.has(id), `the relayout asked about ${id}, not worked out ahead`);
        extra.add(id);
        return false;
    });
    assert.deepEqual(Array.from(warm).sort(), Array.from(cold).sort());
    // (Every answer the relayout needed was there but the ones with no place, which cost nothing.)
    assert.equal(extra.size, Array.from(rotation).filter((id) => ghosts.has(id)).length);
    for (const id of Array.from(rotation)) if (!ghosts.has(id)) assert.ok(memo.has(id), id);
    // (Not taken as "not resting", they stop the rounds at rule E's questions: the budget's were left to the relayout, cold.)
    const bare = new Map<string, boolean>();
    const plain = new ArkRelayoutWait();
    const bareQuestion: RelayoutQuestion = {
        asks: () => arkRestingAsks(ark.candidates, ARK_LIVE_BUDGET.low, EPOCH, ark.held, ark.capacity, (id) => bare.get(id), true),
        ask: (id) => {
            if (!ghosts.has(id)) bare.set(id, ark.resting(id));
        }
    };
    while (plain.step("6|low", false, 1 / 30, bareQuestion, () => (clock += 1))) assert.ok(++frames < 4000, "the wait ends");
    assert.ok(Array.from(rotation).some((id) => !ghosts.has(id) && !bare.has(id)), "the bare rounds stopped short");
});

test("relayout wait: nothing is asked while the reader steers, and that time does not count toward the longest wait", () => {
    const ark = crowdedArk();
    const memo = new Map<string, boolean>();
    let asked = 0;
    const question: RelayoutQuestion = {
        asks: () => arkRestingAsks(ark.candidates, ARK_LIVE_BUDGET.low, EPOCH, ark.held, ark.capacity, (id) => memo.get(id), true),
        ask: (id) => {
            asked++;
            memo.set(id, ark.resting(id));
        }
    };
    const wait = new ArkRelayoutWait();
    // A minute of dragging: it waits, asking nothing, laying nothing out cold.
    for (let k = 0; k < 60 * 30; k++) assert.equal(wait.step("1|low", true, 1 / 30, question, () => 0), true);
    assert.equal(asked, 0);
    assert.equal(wait.waiting, true);
    // At rest: asked (here at no cost: every one in the first frames), then laid out.
    let frames = 0;
    let clock = 0;
    while (wait.step("1|low", false, 1 / 30, question, () => (clock += 0.5))) frames++;
    assert.ok(asked > 0 && frames < 100, `${asked} asks in ${frames} frames`);
});

test("relayout wait: after the longest wait at rest it lays out, whatever is left asked then, as before", () => {
    let n = 0;
    // (Answers that never run out: every list has one more.)
    const question: RelayoutQuestion = {asks: () => [`x${n++}`], ask: () => undefined};
    const wait = new ArkRelayoutWait();
    let frames = 0;
    let clock = 0;
    // (Frames of 1/8 s: the sum is exact.)
    while (wait.step("2|low", false, 0.125, question, () => (clock += 1))) frames++;
    assert.equal(frames, RELAYOUT_REST_S / 0.125);
    assert.ok(n > frames, `${n} lists read`);
    assert.equal(wait.waiting, false);
});

test("relayout wait: an answer that stays unknown (no place) is asked once, not again; the wait still ends", () => {
    const memo = new Map<string, boolean>();
    const asked: string[] = [];
    const question: RelayoutQuestion = {
        asks: () => ["ghost", "a", "b"].filter((id) => !memo.has(id)),
        ask: (id) => {
            asked.push(id);
            if (id !== "ghost") memo.set(id, false);
        }
    };
    const wait = new ArkRelayoutWait();
    let clock = 0;
    let frames = 0;
    while (wait.step("3|low", false, 1 / 60, question, () => clock)) {
        frames++;
        clock += 100;
    }
    assert.deepEqual(asked.sort(), ["a", "b", "ghost"]);
    assert.ok(frames <= 1, `${frames} frames`);
});

test("relayout wait: another budget waited for starts its list again, the time at rest kept; laid out by anyone, nothing waits", () => {
    const lists: string[] = [];
    const question = (name: string): RelayoutQuestion => ({asks: () => [`${name}-next`], ask: (id) => void lists.push(id)});
    const wait = new ArkRelayoutWait();
    // (The clock runs out at once each frame: one list read, nothing asked.)
    let clock = 0;
    const now = () => (clock += RELAYOUT_ASK_MS);
    for (let k = 0; k < Math.floor((RELAYOUT_REST_S - 1) / 0.5); k++) assert.equal(wait.step("4|medium", false, 0.5, question("medium"), now), true);
    // The lighter view on a moment later: the low budget's list now; less than a second at rest is left.
    assert.equal(wait.step("4|low", false, 0.5, question("low"), now), true);
    assert.equal(wait.step("4|low", false, 0.5, question("low"), now), true);
    assert.equal(wait.step("4|low", false, 0.5, question("low"), now), false);
    // Laid out by another caller (a dog's walk, a new read): nothing waits.
    assert.equal(wait.step("5|low", false, 0.1, question("low"), now), true);
    wait.clear();
    assert.equal(wait.waiting, false);
});

test("relayout wait: an answer not done yet (a long search in slices) is asked again, and the lay-out waits for it", () => {
    let goes = 0;
    let known = false;
    const question: RelayoutQuestion = {asks: () => (known ? [] : ["flea"]), ask: () => (known = ++goes === 3)};
    const wait = new ArkRelayoutWait();
    let clock = 0;
    let frames = 0;
    // (Each go takes its frame's whole share.)
    while (wait.step("6|low", false, 1 / 60, question, () => (clock += RELAYOUT_ASK_MS / 2))) assert.ok(++frames < 10);
    assert.equal(goes, 3);
});
