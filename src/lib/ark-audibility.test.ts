import assert from "node:assert/strict";
import test from "node:test";
import {planCalls, type ArkCallSource, type ArkListener} from "@/lib/ark-audio-plan";
import {bedDuck, scheduledCalls, VOICED_MOOD_FACTOR, type ArkCallVoicing} from "@/lib/ark-sound";
import {voiceCarry, voiceProfile} from "@/lib/ark-voice-profile";

/**
 * Lane CALLS audibility (owner 12-05: "I want to hear the animals; I rarely hear dogs barking"): each voice's own rate,
 * bouts and reach; the closest, loudest animals take the voices; the beds duck under a clear call.
 */

const LISTENER: ArkListener = {x: 0, y: 1.6, z: 0, rightX: 1, rightZ: 0};
const DAY = Date.UTC(2026, 11, 5, 12) - Date.UTC(2026, 11, 5, 12) % 60000;

function voicing(slug: string, hours: number, clipSeconds: number, plan?: string): ArkCallVoicing {
    const p = voiceProfile({slug, plan});
    return {perMinute: p.rate! * p.diel(hours) * VOICED_MOOD_FACTOR.awake, boutMax: p.boutMax, boutSeconds: p.boutSeconds, boutGap: p.boutGap, clipSeconds};
}

test("audibility: a dog barks about every minute by day (it was once every three), its bouts the same for every window", () => {
    const dog = voicing("domestic-dog", 12, 3.9);
    const hour = scheduledCalls("dog-1", "awake", 0.4, 2, DAY, DAY + 3_600_000, dog);
    assert.ok(hour.length >= 45 && hour.length <= 110, `${hour.length} barking clips an hour`);
    // The old rule: a "long" bank's pace 0.4, 0.8 a minute: about 19 an hour.
    assert.ok(scheduledCalls("dog-1", "awake", 0.4, 2, DAY, DAY + 3_600_000).length < 30);
    // Any split of the window gives the same calls, bouts across the cut included.
    for (const cut of [7_777, 600_001, 1_800_000]) {
        const halves = [...scheduledCalls("dog-1", "awake", 0.4, 2, DAY, DAY + cut, dog), ...scheduledCalls("dog-1", "awake", 0.4, 2, DAY + cut, DAY + 3_600_000, dog)];
        assert.deepEqual(halves, hour);
    }
    // Asleep or alarmed: no scheduled calls.
    assert.equal(scheduledCalls("dog-1", "asleep", 0.4, 2, DAY, DAY + 3_600_000, dog).length, 0);
});

test("audibility: a bank of short barks gives bouts of several, a gap apart", () => {
    const dog = voicing("domestic-dog", 12, 0.35);
    const calls = scheduledCalls("dog-2", "awake", 1, 6, DAY, DAY + 3_600_000, dog);
    const gaps = calls.slice(1).map((c, i) => c.at - calls[i].at);
    const inBout = gaps.filter((g) => g < 1500).length;
    assert.ok(inBout > calls.length * 0.4, `${inBout} of ${calls.length} follow within 1.5 s`);
    for (const g of gaps) assert.ok(g >= 0);
});

test("audibility: the dawn chorus, the night frogs and crickets, and silence at their quiet hours", () => {
    const n = (slug: string, h: number, plan?: string) => scheduledCalls(`${slug}-1`, "awake", 1, 3, DAY, DAY + 3_600_000, voicing(slug, h, 1.5, plan)).length;
    assert.ok(n("common-blackbird", 6, "bird") > 2.5 * n("common-blackbird", 13, "bird"));
    assert.ok(n("american-bullfrog", 21) > 5 * n("american-bullfrog", 12));
    assert.ok(n("house-cricket", 22) > 8 * n("house-cricket", 13));
});

test("audibility: a lion carries past the old 60 m cut, a songbird is a near sound, a cricket nearer", () => {
    const at = (slug: string, d: number, plan?: string): ArkCallSource => {
        const carry = voiceCarry(voiceProfile({slug, plan}), "high");
        return {id: slug, x: d, y: 1.6, z: 0, mood: "awake", pace: 1, callCount: 2, ref: carry.ref, max: carry.max, voicing: voicing(slug, 23, 2, plan)};
    };
    const heard = (s: ArkCallSource) => planCalls([s], LISTENER, DAY, DAY + 600_000, "high");
    assert.ok(heard(at("african-lion", 110)).length > 0, "a roar at 110 m");
    assert.equal(heard(at("common-blackbird", 70, "bird")).length, 0, "a blackbird at 70 m: not heard");
    assert.equal(heard(at("house-cricket", 30)).length, 0, "a cricket at 30 m: not heard");
    assert.ok(heard(at("house-cricket", 8)).length > 0, "a cricket at 8 m at night");
    // Louder at the same distance: the dog over the blackbird.
    const dog = heard({...at("domestic-dog", 20), voicing: voicing("domestic-dog", 12, 2)})[0];
    const bird = heard({...at("common-blackbird", 20, "bird"), voicing: voicing("common-blackbird", 6, 2, "bird")})[0];
    assert.ok(dog && bird && dog.gain > bird.gain * 1.5, `${dog?.gain} vs ${bird?.gain}`);
});

test("audibility: in a full cap the close, loud, on-screen animals win over a far chorus", () => {
    const carry = (slug: string, plan?: string) => voiceCarry(voiceProfile({slug, plan}), "low");
    const far = Array.from({length: 6}, (_, i): ArkCallSource => ({id: `far-bird-${i}`, x: 18 + i, y: 1.6, z: 5, mood: "dawn", pace: 1, callCount: 3, ...carry("common-blackbird", "bird"), voicing: voicing("common-blackbird", 6, 2, "bird")}));
    const dog: ArkCallSource = {id: "near-dog", x: 5, y: 0.5, z: 1, mood: "awake", pace: 0.4, callCount: 2, ...carry("domestic-dog"), voicing: voicing("domestic-dog", 6, 3.9), visible: true};
    const plan = planCalls([...far, dog], LISTENER, DAY, DAY + 600_000, "low");
    assert.ok(plan.some((c) => c.animalId === "near-dog"), "the dog close by is heard");
});

test("audibility: the beds duck under a clear call, not under a faint one, never below half", () => {
    assert.equal(bedDuck([]), 1);
    assert.ok(bedDuck([0.05]) > 0.99);
    assert.ok(bedDuck([0.4]) < 0.75);
    assert.equal(bedDuck([1, 0.9]), 0.5);
});
