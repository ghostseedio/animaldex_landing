/**
 * GUIDE-MERGE (owner 2026-12-19): ONE "Guide {name}" button where Control, Steer, Practise it and Guide it live were; the chat keeps
 * talking while guiding and tells the animal (`guided`); a typed order of the guided animal pauses guiding, then it resumes.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {readdirSync, readFileSync} from "node:fs";
import {arkGuideDanger, arkGuidedWire, arkGuideOrderSeen, linkArkGuideCapture, onArkGuideRequest, resetArkGuideForTests, setArkGuide, setArkGuideDanger, type ArkGuideRequest} from "./ark-guide";
import {arkGuideButtonFor, arkGuideLabel, arkGuideWords} from "./ark-guide-words";
import {guidedDoing, guidedFromRequest, guidedPromptLines} from "./ask-animaldex/ark-guided";

const ANIMAL = "5A1E3C4B-0000-4000-8000-00000000A001";
const CAPTURE = "c0ffee00-0000-4000-8000-0000000000c1";

test("the chat's `guided` only for the guided animal's own card chat, with what it is doing", () => {
    resetArkGuideForTests();
    assert.deepEqual(arkGuidedWire(CAPTURE), {});
    const unlink = linkArkGuideCapture(ANIMAL, CAPTURE);
    assert.deepEqual(arkGuidedWire(CAPTURE), {});
    setArkGuide({animalId: ANIMAL, name: "Luna", mode: "live", own: true}, () => "Running · since 2 min");
    assert.deepEqual(arkGuidedWire(CAPTURE.toUpperCase()), {guided: {mode: "live", doing: "Running"}});
    assert.deepEqual(arkGuidedWire("another-capture"), {});
    setArkGuide({animalId: ANIMAL, name: "Luna", mode: "practice", own: true}, () => null);
    assert.deepEqual(arkGuidedWire(CAPTURE), {guided: {mode: "practice"}});
    // (Someone else's animal never tells a chat anything.)
    setArkGuide({animalId: ANIMAL, name: "Luna", mode: "practice", own: false});
    assert.deepEqual(arkGuidedWire(CAPTURE), {});
    unlink();
    setArkGuide({animalId: ANIMAL, name: "Luna", mode: "live", own: true});
    assert.deepEqual(arkGuidedWire(CAPTURE), {});
});

test("an order card: a fresh open order of the guided animal pauses guiding once; its result resumes it", () => {
    resetArkGuideForTests();
    const asked: ArkGuideRequest[] = [];
    onArkGuideRequest((request) => {
        asked.push(request);
        return true;
    });
    linkArkGuideCapture(ANIMAL, CAPTURE);
    const now = Date.parse("2026-12-19T12:00:00Z");
    const card = {orderId: "42", captureId: CAPTURE, createdAt: "2026-12-19T11:59:50Z", settled: false, refusal: false};
    arkGuideOrderSeen(card, now);
    assert.equal(asked.length, 0, "nothing guided: nothing asked");
    setArkGuide({animalId: ANIMAL, name: "Luna", mode: "escape", own: true});
    arkGuideOrderSeen({...card, createdAt: "2026-12-19T11:50:00Z"}, now);
    assert.equal(asked.length, 0, "an old card scrolled into view never pauses");
    arkGuideOrderSeen({...card, refusal: true}, now);
    assert.equal(asked.length, 0, "a refusal is not acted");
    arkGuideOrderSeen(card, now);
    arkGuideOrderSeen(card, now);
    assert.deepEqual(asked, [{kind: "order", orderId: "42", animalId: ANIMAL.toLowerCase()}]);
});

test("danger marks, and the words with English key by key", () => {
    resetArkGuideForTests();
    assert.equal(arkGuideDanger(ANIMAL), false);
    setArkGuideDanger(ANIMAL, true);
    assert.equal(arkGuideDanger(ANIMAL.toLowerCase()), true);
    setArkGuideDanger(ANIMAL, false);
    assert.equal(arkGuideDanger(ANIMAL), false);
    assert.equal(arkGuideLabel(null, "Luna"), "Guide Luna");
    assert.equal(arkGuideLabel({button: "{name} führen"}, "Luna"), "Luna führen");
    assert.equal(arkGuideLabel({button: "führen"}, "Luna"), "Guide Luna", "a template without {name} is not used");
    assert.equal(arkGuideWords({practice: ""}).practice, "Practice · doesn't count");
    assert.equal(arkGuideButtonFor("pt-BR", "Luna"), "Guiar Luna");
    assert.equal(arkGuideButtonFor("zh-TW", "Luna"), "引導Luna");
    assert.equal(arkGuideButtonFor("xx", "Luna"), "Guide Luna");
});

test("every locale bundle has the guide words, and the remote line keeps both placeholders", () => {
    const files = ["src/data/locales/en.json", "src/data/locales/id.json"];
    for (const name of readdirSync("src/data/locales/ark")) if (name.endsWith(".json")) files.push(`src/data/locales/ark/${name}`);
    assert.equal(files.length, 45);
    for (const file of files) {
        const ark = JSON.parse(readFileSync(file, "utf8")).ark;
        for (const key of ["button", "short", "practice", "danger", "stop", "order", "back", "talk", "othersOnly", "guiding"]) assert.ok(typeof ark.guide?.[key] === "string" && ark.guide[key].trim(), `${file} ark.guide.${key}`);
        assert.ok(ark.guide.button.includes("{name}") && ark.guide.guiding.includes("{name}"), file);
        assert.ok(ark.steer.remote.line.includes("{name}") && ark.steer.remote.line.includes("{doing}"), file);
        assert.ok(!/steer/i.test(ark.steer.remote.line), `${file}: no "Steered by"`);
    }
});

test("the card has one Guide button and no Control, Steer or Practise it", () => {
    const card = readFileSync("src/app/[locale]/(composited)/ark/ark-animal-card.tsx", "utf8");
    assert.match(card, /data-testid="ark-card-guide"/);
    for (const gone of ['data-testid="ark-card-control"', 'data-testid="ark-card-practice"', "<ArkCardPractise"]) assert.ok(!card.includes(gone), gone);
});

test("the chat server's twin: modes, plain doing, one user-turn line", () => {
    assert.deepEqual(guidedFromRequest({mode: "escape", doing: "Running · 2 min"}), {mode: "escape", doing: "Running"});
    assert.equal(guidedFromRequest({mode: "steer"}), null);
    assert.equal(guidedDoing("@fern"), null);
    const line = guidedPromptLines({mode: "live", doing: null});
    assert.equal(line.length, 1);
    assert.match(line[0], /^ark_being_guided/);
});
