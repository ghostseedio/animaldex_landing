import assert from "node:assert/strict";
import test from "node:test";
import {LIVE_RETRY_REASONS, liveRefusalFallback} from "@/lib/ark-guide-refusal";
import {controlLine} from "@/lib/ark-live-config";

const own = {practiceOn: true, own: true, escape: false, name: "Luna"};

test("guide: a live start refused for the Ark's moment goes on in practice, and the line says why", () => {
    for (const reason of LIVE_RETRY_REASONS) {
        const fallback = liveRefusalFallback(reason, own);
        assert.ok(fallback, `${reason}: practice instead`);
        assert.ok(fallback.line.startsWith(controlLine("refused", reason)), `${reason}: the refusal's own words first`);
        assert.ok(fallback.line.includes("Practising Luna") && fallback.line.includes("nothing counts") && fallback.line.includes("try live again"), fallback.line);
    }
    // The wire's `not_now` (engine-live said no, was slow, or answered what ark-control cannot read) is the one the owner met.
    assert.equal(liveRefusalFallback("not_now", own)?.line, "Not just now: try again in a moment. Practising Luna for now: nothing counts. Turn practice off in the bar to try live again.");
});

test("guide: no practice instead where it would not help or is not offered; those keep their plain line", () => {
    assert.equal(liveRefusalFallback("not_now", {...own, practiceOn: false}), null, "practice is not offered");
    assert.equal(liveRefusalFallback("not_now", {...own, own: false}), null, "not its owner's animal (it is practice already)");
    assert.equal(liveRefusalFallback("not_now", {...own, escape: true}), null, "a real peril: practice does not save it");
    for (const reason of ["age", "age_needed", "signed_out", "not_yours", "sessile", "egg", "lying_up", "gone", "carried", "dormant", "human", "cooldown", "daily_limit", "rate", "other_animal", "not_here", null, undefined, "something_new"]) {
        assert.equal(liveRefusalFallback(reason, own), null, `${reason}: the plain line`);
    }
});
