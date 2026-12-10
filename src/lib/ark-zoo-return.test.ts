import test from "node:test";
import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import {ARK_LIFE_WORDS_EN, type ArkCaptureLife} from "@/lib/ark-capture-lives";
import {decodeArkCapturePlace} from "@/lib/ark-capture-place";
import {
    ARK_ZOO_RETURN_DEFAULT_CREDITS,
    ARK_ZOO_RETURN_PROBLEMS,
    arkCanOfferZooReturn,
    arkZooReturnCredits,
    arkZooReturnOutcome,
    arkZooReturnProblem,
    arkZooReturnRefusal,
    arkZooReturnUnavailable,
    decodeArkZooReturn,
    markArkZooReturnUnavailable
} from "@/lib/ark-zoo-return";
import {fillPluralWords} from "@/lib/plural-words";

/**
 * C34-FOLLOWUPS 4 (web): "Back into the zoo". The route's error mapping, the sheet's reading of its answer, the button's
 * show / hide rule and the 45 bundles' words. The price is the server's: nothing here writes one.
 */

const ID = "6f1c2b9e-1111-4a6b-8c3d-0123456789ab";
const ANIMAL = "0b7c2b9e-2222-4a6b-8c3d-0123456789ab";
const RELEASED_ROW = {capture_id: ID, animal_id: ANIMAL, place: "wild", area: null, not_aboard_reason: null, upkeep_credits: null, upkeep_free_days: null,
    upkeep_period_days: null, upkeep_due_at: null, upkeep_renews: null, restore_credits: null, release_credits: null, release_available: null,
    release_reasons: [], pro: false, ark_days_per_real_day: "26", released_at: "2026-12-09T08:00:00Z", released_from: "zoo"};

const life = (status: ArkCaptureLife["status"]): Pick<ArkCaptureLife, "status"> => ({status});
const place = (over: Record<string, unknown> = {}) => decodeArkCapturePlace({...RELEASED_ROW, ...over});

test("the server's messages map to codes, wrapped or bare; anything else is 'failed'", () => {
    for (const code of ARK_ZOO_RETURN_PROBLEMS) {
        if (code === "failed") continue;
        assert.equal(arkZooReturnProblem(code), code);
        assert.equal(arkZooReturnProblem(`ERROR: ${code.toUpperCase()}`), code, `${code} upper-case`);
    }
    for (const message of ["not_authenticated", "zoo_return_key_invalid", "zoo_return_unavailable", "zoo_return_not_owner", "zoo_return_gone", "zoo_return_not_released", "zoo_return_card_in_trade", "zoo_return_not_now", "insufficient_credits"]) {
        assert.ok((ARK_ZOO_RETURN_PROBLEMS as readonly string[]).includes(message), `${message} is a known problem`);
        assert.equal(arkZooReturnProblem(message), message);
    }
    assert.equal(arkZooReturnProblem("something exploded"), "failed");
    assert.equal(arkZooReturnProblem(null), "failed");
    assert.equal(arkZooReturnProblem(undefined), "failed");
    assert.equal(arkZooReturnProblem(""), "failed");
});

test("the route's refusals: a missing function and a switched-off server read as unavailable (503), a known refusal is 400, sign-in 401, the rest 502", () => {
    assert.deepEqual(arkZooReturnRefusal({code: "PGRST202", message: "Could not find the function public.ark_zoo_return_v1"}, true), {code: "zoo_return_unavailable", status: 503});
    assert.deepEqual(arkZooReturnRefusal({code: "P0001", message: "zoo_return_unavailable"}, false), {code: "zoo_return_unavailable", status: 503});
    assert.deepEqual(arkZooReturnRefusal({code: "P0001", message: "insufficient_credits"}, false), {code: "insufficient_credits", status: 400});
    for (const message of ["zoo_return_not_owner", "zoo_return_gone", "zoo_return_not_released", "zoo_return_card_in_trade", "zoo_return_not_now", "zoo_return_key_invalid"]) {
        assert.deepEqual(arkZooReturnRefusal({code: "P0001", message}, false), {code: message, status: 400}, message);
    }
    assert.deepEqual(arkZooReturnRefusal({code: "P0001", message: "not_authenticated"}, false), {code: "not_authenticated", status: 401});
    assert.deepEqual(arkZooReturnRefusal({code: "XX000", message: "boom"}, false), {code: "failed", status: 502});
    assert.deepEqual(arkZooReturnRefusal({}, false), {code: "failed", status: 502});
});

test("the server's success decodes (a replay too); anything else is not one", () => {
    const made = decodeArkZooReturn({returned: true, replay: false, credits_spent: 8, pro: false, enclosure: "small_mammals-2", paid_until: "2027-01-09T10:00:00Z", balance: 12});
    assert.deepEqual(made, {returned: true, replay: false, creditsSpent: 8, pro: false, enclosure: "small_mammals-2", paidUntil: "2027-01-09T10:00:00Z", balance: 12});
    const replay = decodeArkZooReturn({returned: true, replay: true, credits_spent: 0, enclosure: "small_mammals-2", paid_until: null, balance: 4});
    assert.equal(replay?.replay, true);
    assert.equal(replay?.creditsSpent, 0);
    assert.equal(replay?.paidUntil, null);
    const pro = decodeArkZooReturn({returned: true, replay: false, credits_spent: 0, pro: true, balance: 50});
    assert.equal(pro?.pro, true);
    assert.equal(decodeArkZooReturn({returned: false}), null);
    assert.equal(decodeArkZooReturn(null), null);
    assert.equal(decodeArkZooReturn([]), null);
    assert.equal(decodeArkZooReturn({restored: true}), null);
});

test("the sheet reads the route's answer: done (with what was spent), short, unavailable, failed", () => {
    assert.deepEqual(arkZooReturnOutcome(true, {ok: true, zooReturn: {returned: true, replay: false, creditsSpent: 8, pro: false, enclosure: null, paidUntil: null, balance: 2}}), {kind: "done", creditsSpent: 8});
    assert.deepEqual(arkZooReturnOutcome(true, {ok: true, zooReturn: {returned: true, replay: true, creditsSpent: 0, pro: false, enclosure: null, paidUntil: null, balance: 2}}), {kind: "done", creditsSpent: 0});
    // ok with nothing usable in it is not a success.
    assert.deepEqual(arkZooReturnOutcome(true, {ok: true}), {kind: "failed"});
    assert.deepEqual(arkZooReturnOutcome(true, {ok: true, zooReturn: {returned: false}}), {kind: "failed"});
    assert.deepEqual(arkZooReturnOutcome(false, {ok: false, code: "insufficient_credits"}), {kind: "short"});
    assert.deepEqual(arkZooReturnOutcome(false, {ok: false, code: "zoo_return_unavailable"}), {kind: "unavailable"});
    for (const code of ["zoo_return_gone", "zoo_return_not_now", "zoo_return_card_in_trade", "zoo_return_not_owner", "not_authenticated", "failed", "wat"]) {
        assert.deepEqual(arkZooReturnOutcome(false, {ok: false, code}), {kind: "failed"}, code);
    }
    assert.deepEqual(arkZooReturnOutcome(false, null), {kind: "failed"});
    // A 200 that says not ok is not a success.
    assert.deepEqual(arkZooReturnOutcome(true, {ok: false, code: "zoo_return_gone"}), {kind: "failed"});
});

test("the button shows for a released, alive animal only; hidden for every other state and once the server is known to lack it", () => {
    const released = place()!;
    assert.ok(released);
    assert.equal(arkCanOfferZooReturn(life("alive"), released, false), true);
    // Not alive: recovering, gone, not aboard, no life read.
    for (const status of ["recovering", "gone", "not_aboard"] as const) assert.equal(arkCanOfferZooReturn(life(status), released, false), false, status);
    assert.equal(arkCanOfferZooReturn(null, released, false), false);
    assert.equal(arkCanOfferZooReturn(undefined, released, false), false);
    // No place read, no animal, or the animal was never released.
    assert.equal(arkCanOfferZooReturn(life("alive"), null, false), false);
    assert.equal(arkCanOfferZooReturn(life("alive"), place({animal_id: null}), false), false);
    assert.equal(arkCanOfferZooReturn(life("alive"), place({released_at: null, released_from: null}), false), false, "wild from the start");
    assert.equal(arkCanOfferZooReturn(life("alive"), place({released_at: null}), false), false, "no release date");
    assert.equal(arkCanOfferZooReturn(life("alive"), place({place: "zoo", area: "zoo", released_at: null, released_from: null}), false), false, "already in the zoo");
    assert.equal(arkCanOfferZooReturn(life("alive"), place({place: "zoo", area: "zoo"}), false), false, "back in the zoo, a stale release date");
    // The server cannot do it (no function / switch off): hidden.
    assert.equal(arkCanOfferZooReturn(life("alive"), released, true), false);
});

test("the page remembers that the server cannot do it, and the rule follows", () => {
    const released = place()!;
    assert.equal(arkZooReturnUnavailable(), false);
    assert.equal(arkCanOfferZooReturn(life("alive"), released), true);
    markArkZooReturnUnavailable();
    try {
        assert.equal(arkZooReturnUnavailable(), true);
        assert.equal(arkCanOfferZooReturn(life("alive"), released), false);
    } finally {
        markArkZooReturnUnavailable(false);
    }
    assert.equal(arkCanOfferZooReturn(life("alive"), released), true);
});

test("the price: the place read's upkeep price, 8 when it has none, nothing for Pro", () => {
    assert.equal(ARK_ZOO_RETURN_DEFAULT_CREDITS, 8);
    assert.equal(arkZooReturnCredits(place()), 8);
    assert.equal(arkZooReturnCredits(null), 8);
    assert.equal(arkZooReturnCredits(place({upkeep_credits: 12})), 12);
    assert.equal(arkZooReturnCredits(place({upkeep_credits: 0})), 0);
    assert.equal(arkZooReturnCredits(place({pro: true})), 0);
    assert.equal(arkZooReturnCredits(place({pro: true, upkeep_credits: 8})), 0);
});

test("English: the button's plural and the bodies", () => {
    assert.equal(fillPluralWords(ARK_LIFE_WORDS_EN.zooReturnButton, {credits: 8}, "en"), "Back into the zoo · 8 Credits");
    assert.equal(fillPluralWords(ARK_LIFE_WORDS_EN.zooReturnButton, {credits: 1}, "en"), "Back into the zoo · 1 Credit");
    assert.equal(ARK_LIFE_WORDS_EN.zooReturnTitle, "Back into the zoo");
    assert.equal(ARK_LIFE_WORDS_EN.zooReturnBody, "It leaves the wild and goes back into a zoo enclosure. This pays its first month of zoo upkeep.");
    assert.equal(ARK_LIFE_WORDS_EN.zooReturnBodyPro, "It leaves the wild and goes back into a zoo enclosure. Zoo upkeep is free with Pro.");
    assert.equal(ARK_LIFE_WORDS_EN.zooReturnDone, "Back in the zoo");
});

const LOCALES = path.join(process.cwd(), "src/data/locales");
const FILES = ["en.json", "id.json", ...readdirSync(path.join(LOCALES, "ark")).filter((f) => f.endsWith(".json")).map((f) => `ark/${f}`)];
const bundle = (file: string) => JSON.parse(readFileSync(path.join(LOCALES, file), "utf8"));
const langOf = (file: string) => path.basename(file, ".json");

test("every one of the 45 bundles has the zoo return words; the button's plural resolves for any count in its own language", () => {
    assert.ok(FILES.length >= 45, `45 bundles, got ${FILES.length}`);
    for (const file of FILES) {
        const lang = langOf(file);
        const lives = bundle(file).companions.ark.lives;
        for (const key of ["zooReturnButton", "zooReturnTitle", "zooReturnBody", "zooReturnBodyPro", "zooReturnDone"] as const) {
            assert.ok(typeof lives[key] === "string" && lives[key].trim(), `${file} lives.${key}`);
        }
        assert.ok(!/[{}#%]/.test(lives.zooReturnTitle + lives.zooReturnBody + lives.zooReturnBodyPro + lives.zooReturnDone), `${file}: the plain words carry no placeholders`);
        assert.ok(/\{credits, plural,.*\bother \{/.test(lives.zooReturnButton), `${file} zooReturnButton is a plural with an 'other' form`);
        assert.ok(!lives.zooReturnButton.includes("%lld"), `${file} no iOS placeholder left`);
        for (const n of [0, 1, 2, 3, 5, 8, 11, 21, 100]) {
            const text = fillPluralWords(lives.zooReturnButton, {credits: n}, lang);
            assert.ok(text.trim() && !/[{}#]/.test(text), `${file} zooReturnButton(${n}) = ${text}`);
        }
        // It says its number, in this language's digits (Arabic may spell 1 and 2 in words: the 8 always shows).
        const eight = fillPluralWords(lives.zooReturnButton, {credits: 8}, lang);
        assert.ok(/\p{Nd}/u.test(eight), `${file} zooReturnButton(8) says 8: ${eight}`);
        // The Pro button, the confirm's title and the priced button all start from the same words.
        assert.ok(lives.zooReturnBody !== lives.zooReturnBodyPro, `${file} the Pro body differs from the paid one`);
    }
});
