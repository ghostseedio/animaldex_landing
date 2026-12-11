import assert from "node:assert/strict";
import test from "node:test";
import {ARK_MOMENTS_WORDS_EN} from "@/lib/ark-phase2-words";
import {
    captureProofFromRow,
    captureProofOutcomeLabel,
    decodeCaptureProof,
    decodeCaptureProofRow,
    decodeCaptureProofs,
    isMissingCaptureProofsFunction,
    momentsTiles,
    type CaptureVideo
} from "@/lib/capture-videos";

const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";

test("proof rows: only journal-proofs media, safe paths, trimmed words", () => {
    const row = decodeCaptureProofRow({
        id: P1, is_trial: true, title: "Follow the Trail", account: "  I followed it all week. ", outcome: "worked",
        done_at: "2026-12-10T10:00:00Z",
        media: [
            {bucket: "journal-proofs", path: "u/steps/s/a.jpg", type: "photo"},
            {bucket: "journal-proofs", path: "u/steps/s/b.mp4", type: "video"},
            {bucket: "capture-media", path: "u/x.jpg", type: "photo"},
            {bucket: "journal-proofs", path: "../etc/passwd", type: "photo"}
        ]
    });
    assert.ok(row);
    assert.equal(row.account, "I followed it all week.");
    assert.equal(row.outcome, "worked");
    assert.deepEqual(row.media.map((m) => [m.path, m.isVideo]), [["u/steps/s/a.jpg", false], ["u/steps/s/b.mp4", true]]);
    assert.equal(decodeCaptureProofRow({id: P2, done_at: "2026-12-10T10:00:00Z", media: []}), null);
    assert.equal(decodeCaptureProofRow({id: "nope", done_at: "2026-12-10T10:00:00Z", media: [{bucket: "journal-proofs", path: "a/b.jpg"}]}), null);

    const proof = captureProofFromRow(row, ["https://x.supabase.co/sign/a", null]);
    assert.deepEqual(proof?.media, [{url: "https://x.supabase.co/sign/a", isVideo: false}]);
    assert.equal(captureProofFromRow(row, [null, null]), null);
    assert.deepEqual(decodeCaptureProof(JSON.parse(JSON.stringify(proof))), proof);
    assert.deepEqual(decodeCaptureProofs({available: true, videos: []}), []);
});

test("proofs sit among clips by date and never take the free clip's place", () => {
    const clip = (id: string, createdAt: string): CaptureVideo => ({
        id, kind: "moment", playUrl: "https://x/v.mp4", posterUrl: null, seconds: 8, createdAt, caption: null,
        powerName: null, powerLine: null, speciesName: null, shareUrl: null, isPublic: true
    });
    const proof = (id: string, doneAt: string) => ({id, isTrial: false, title: "", account: null, outcome: null, doneAt, media: [{url: "https://x/p.jpg", isVideo: false}]});
    const tiles = momentsTiles([clip("c1", "2026-12-08T10:00:00Z"), clip("c2", "2026-11-01T10:00:00Z")], [proof(P1, "2026-12-10T10:00:00Z"), proof(P2, "2026-12-07T10:00:00Z")]);
    assert.deepEqual(tiles.map(({tile, clipIndex}) => [tile.kind === "clip" ? tile.video.id : tile.proof.id, clipIndex]), [[P1, -1], ["c1", 0], [P2, -1], ["c2", 1]]);
});

test("outcome words and the missing function", () => {
    assert.equal(captureProofOutcomeLabel("didnt_work", ARK_MOMENTS_WORDS_EN), "Didn't work this time");
    assert.equal(captureProofOutcomeLabel(null, ARK_MOMENTS_WORDS_EN), null);
    assert.ok(isMissingCaptureProofsFunction({code: "PGRST202"}));
    assert.ok(!isMissingCaptureProofsFunction({code: "28000", message: "not_authenticated"}));
});
