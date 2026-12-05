import {test} from "node:test";
import assert from "node:assert/strict";
import {controlEndMoment, practiceCaughtLine, ANIMAL_END_REASONS, CAPTURE_HREF} from "@/lib/ark-control-end";
import {ARK_HEARTS_ENGLISH, arkHeartsWords, type ArkAnimalHearts} from "@/lib/ark-hearts";
import {controlLine} from "@/lib/ark-live-config";

const NOW = Date.parse("2026-12-03T12:00:00Z");
const fox = (over: Partial<ArkAnimalHearts> = {}): ArkAnimalHearts => ({id: "a", captureId: "c", hearts: 2, status: "recovering", returnsAt: new Date(NOW + 26 * 3_600_000).toISOString(), cause: "died_old", revives: 0, name: "Red Fox", modelSlug: "red-fox", ...over});
const base = {name: "Your Red Fox", species: "Red Fox", heartsWords: ARK_HEARTS_ENGLISH, now: NOW};

test("PC-FEEL item 5: a heart spent says how it died, when it returns home and the hearts left; the camera holds; next is Watch or Steer another", () => {
    const m = controlEndMoment("lying_up", {...base, hearts: fox()})!;
    assert.equal(m.line, "Your Red Fox died (old age). It used a heart and returns home tomorrow. 2 hearts left.");
    assert.equal(m.tone, "loss");
    assert.equal(m.hold, true);
    assert.deepEqual(m.moves.map((x) => x.label), ["Watch the Ark", "Steer another animal"]);
    assert.equal(controlEndMoment("lying_up", {...base, hearts: fox({hearts: 1, cause: "starved"})})!.line, "Your Red Fox died (starved). It used a heart and returns home tomorrow. 1 heart left.");
    assert.match(controlEndMoment("died", {...base, hearts: fox({hearts: 0, cause: "eaten", returnsAt: new Date(NOW + 5 * 3_600_000).toISOString()})})!.line, /died \(caught by a predator\)\. It used a heart and returns home in about 5 hours\. No hearts left\.$/);
    // (Hearts as survived attacks: what it survived, not a death.)
    const rules = {hearts: true, escape: true, oldAge: "final" as const};
    const escape = controlEndMoment("caught", {...base, hearts: fox({cause: "eaten"}), rules, heartsWords: arkHeartsWords(null, rules)})!;
    assert.equal(escape.line, "Your Red Fox was caught but got away, wounded. It used a heart and returns home tomorrow. 2 hearts left.");
});

test("a mosquito swatted by its host: said as swatted, never as a predator's catch", () => {
    assert.equal(controlEndMoment("lying_up", {...base, hearts: fox({hearts: 1, cause: "swatted"})})!.line, "Your Red Fox died (swatted). It used a heart and returns home tomorrow. 1 heart left.");
    const rules = {hearts: true, escape: true, oldAge: "final" as const};
    assert.equal(controlEndMoment("lying_up", {...base, hearts: fox({cause: "swatted"}), rules, heartsWords: arkHeartsWords(null, rules)})!.line, "Your Red Fox was swatted but got away, hurt. It used a heart and returns home tomorrow. 2 hearts left.");
});

test("PC-FEEL item 5: the last life: died for good, Capture a new one; Get hearts only while the server says it can still be revived", () => {
    const m = controlEndMoment("died", {...base, hearts: null})!;
    assert.equal(m.line, "Your Red Fox has died for good.");
    assert.equal(m.tone, "final");
    assert.deepEqual(m.moves, [{kind: "capture", label: "Capture a new Red Fox", href: CAPTURE_HREF}]);
    const revivable = controlEndMoment("died", {...base, hearts: null, revivable: true})!;
    assert.deepEqual(revivable.moves.map((x) => x.kind), ["get_hearts", "capture"]);
});

test("PC-FEEL item 5: lying up, caught, carried, moved and dormant each have their own plain line; the rest keep the toast", () => {
    const lines = ["lying_up", "caught", "carried", "moved", "dormant"].map((r) => controlEndMoment(r, {...base, hearts: null})!.line);
    assert.equal(new Set(lines).size, 5);
    for (const line of lines) assert.match(line, /^Your Red Fox /);
    assert.equal(controlEndMoment("carried", {...base, hearts: null})!.hold, false);
    for (const reason of ["player", "session_limit", "silence", "disconnect", "cover", "left", "shutdown"]) {
        assert.equal(ANIMAL_END_REASONS.has(reason), false);
        assert.equal(controlEndMoment(reason, {...base, hearts: null}), null, reason);
        assert.notEqual(controlLine("ended", reason), "", reason);
    }
    assert.equal(practiceCaughtLine("Leopard", "your Impala"), "The Leopard caught your Impala (practice: no heart is lost)");
});
