import assert from "node:assert/strict";
import {readFileSync, readdirSync, statSync} from "node:fs";
import {dirname, join} from "node:path";
import {test} from "node:test";
import {fileURLToPath} from "node:url";
import {
    captureFileRowFilter,
    createPublicFileMemory,
    decideCaptureFileAccess,
    mayShareCaptureResponse,
    PRIVATE_FRESH_MS,
    PUBLIC_FRESH_MS,
    PUBLIC_KEEP_MS
} from "./capture-file-rules";

const OWNER = "11111111-2222-4333-8444-555555555555";
const CAPTURE = "66666666-7777-4888-8999-000000000000";
const PATH = `${OWNER}/${CAPTURE}/primary.jpg`;
const src = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts: string[]) => readFileSync(join(src, ...parts), "utf8");

function asker(answers: {tookIt?: boolean; isPublic?: boolean; isInvited?: boolean; isOperator?: boolean}) {
    const asked: string[] = [];
    const one = (name: "tookIt" | "isPublic" | "isInvited" | "isOperator") => async () => {
        asked.push(name);
        return answers[name] ?? false;
    };
    return {asked, ask: {tookIt: one("tookIt"), isPublic: one("isPublic"), isInvited: one("isInvited"), isOperator: one("isOperator")}};
}

test("a file nobody says yes to is shown to nobody", async () => {
    const {ask, asked} = asker({});
    assert.equal(await decideCaptureFileAccess(ask), null);
    assert.deepEqual(asked, ["tookIt", "isPublic", "isInvited", "isOperator"]);
});

test("the first yes decides, and nothing after it is asked", async () => {
    const taker = asker({tookIt: true, isPublic: true});
    assert.equal(await decideCaptureFileAccess(taker.ask), "taker");
    assert.deepEqual(taker.asked, ["tookIt"]);

    const visitor = asker({isPublic: true});
    assert.equal(await decideCaptureFileAccess(visitor.ask), "everyone");
    assert.deepEqual(visitor.asked, ["tookIt", "isPublic"]);

    assert.equal(await decideCaptureFileAccess(asker({isInvited: true}).ask), "invited");
    assert.equal(await decideCaptureFileAccess(asker({isOperator: true}).ask), "operator");
});

test("only a public file asked for without a session may sit in a cache people share", () => {
    assert.equal(mayShareCaptureResponse("everyone", false), true);
    assert.equal(mayShareCaptureResponse("everyone", true), false);
    // An operator has no member session: that alone must not make the answer shareable.
    for (const access of ["taker", "invited", "operator", null] as const) {
        assert.equal(mayShareCaptureResponse(access, false), false, String(access));
        assert.equal(mayShareCaptureResponse(access, true), false, String(access));
    }
});

test("a yes is kept five minutes, a no one minute, and then asked again", async () => {
    let clock = 1_000_000;
    let answer: boolean | null = true;
    let questions = 0;
    const isPublic = createPublicFileMemory(async () => { questions += 1; return answer; }, () => clock);

    assert.equal(await isPublic("captures", PATH), true);
    clock += PUBLIC_FRESH_MS - 1;
    assert.equal(await isPublic("captures", PATH), true);
    assert.equal(questions, 1);

    // Made private: gone once the five minutes are over.
    answer = false;
    clock += 1;
    assert.equal(await isPublic("captures", PATH), false);
    assert.equal(questions, 2);

    // Public again: back within a minute.
    answer = true;
    clock += PRIVATE_FRESH_MS - 1;
    assert.equal(await isPublic("captures", PATH), false);
    clock += 1;
    assert.equal(await isPublic("captures", PATH), true);
    assert.equal(questions, 3);
});

test("without an answer from the database an earlier yes lasts an hour, a no stays a no, and an unknown file is not shown", async () => {
    let clock = 5_000_000;
    let answer: boolean | null = null;
    const isPublic = createPublicFileMemory(async () => answer, () => clock);
    assert.equal(await isPublic("captures", PATH), false);

    answer = true;
    assert.equal(await isPublic("captures", PATH), true);
    answer = null;
    clock += PUBLIC_KEEP_MS - 1;
    assert.equal(await isPublic("captures", PATH), true);
    clock += 1;
    assert.equal(await isPublic("captures", PATH), false);

    const failing = createPublicFileMemory(async () => { throw new Error("no connection"); }, () => clock);
    assert.equal(await failing("captures", PATH), false);

    let said: boolean | null = false;
    const wasPrivate = createPublicFileMemory(async () => said, () => clock);
    assert.equal(await wasPrivate("captures", PATH), false);
    said = null;
    clock += PRIVATE_FRESH_MS;
    assert.equal(await wasPrivate("captures", PATH), false);
});

test("twenty requests for one photo at the same moment are one question, and two files are never mixed up", async () => {
    let questions = 0;
    const isPublic = createPublicFileMemory(async (_bucket, path) => {
        questions += 1;
        await new Promise((resolve) => setTimeout(resolve, 5));
        return path === PATH;
    });
    const answers = await Promise.all(Array.from({length: 20}, () => isPublic("captures", PATH)));
    assert.ok(answers.every(Boolean));
    assert.equal(questions, 1);
    assert.equal(await isPublic("captures", `${OWNER}/${CAPTURE}/other.jpg`), false);
    // The same path in another bucket is another file.
    assert.equal(await isPublic("capture-media", PATH), true);
    assert.equal(questions, 3);
});

test("a file's row is looked for under the original and the three smaller sizes, bucket and path together", () => {
    const filter = captureFileRowFilter("captures", PATH);
    assert.equal(filter.split("and(").length - 1, 4);
    for (const prefix of ["", "feed_1200_", "card_640_", "thumb_320_"]) {
        assert.ok(filter.includes(`and(${prefix}storage_bucket.eq."captures",${prefix}storage_path.eq."${PATH}")`), prefix || "original");
    }
});

test("every route that delivers a capture file asks who may see it before it opens the file", () => {
    const deliver = {
        "app/api/capture-images/[captureId]/route.ts": "respondWithCapturePhoto(",
        "app/api/capture-images/[captureId]/card/route.ts": "captureFileAccess(request, reference.imageBucket, reference.imagePath)",
        "app/api/capture-media/[captureId]/route.ts": "captureFileAccess(request, bucket, path)",
        "app/api/species-images/[slug]/route.ts": "captureFileAccess(request, reference.imageBucket, reference.imagePath)"
    };
    for (const [file, check] of Object.entries(deliver)) {
        const source = read(file);
        assert.ok(source.includes(check), file);
        const body = source.slice(source.indexOf("export async function GET"));
        if (check.startsWith("captureFileAccess")) {
            assert.ok(body.indexOf("captureFileAccess(") < body.lastIndexOf("createSignedStorageUrl("), `${file}: asked before signing`);
        }
    }
    const response = read("lib/capture-photo-response.ts");
    const answer = response.slice(response.indexOf("export async function respondWithCapturePhoto"));
    assert.ok(answer.indexOf("captureFileAccess(") > 0);
    assert.ok(answer.indexOf("captureFileAccess(") < answer.indexOf("createSignedStorageUrl("));
    assert.ok(answer.indexOf("captureFileAccess(") < answer.indexOf("getBrandedCapturePhoto("));
    // The credit follows the file, not the address.
    assert.doesNotMatch(answer, /getPublicCaptureUsername\(captureId\)/);
});

/** Every file that opens stored files with the server's own rights is on this list, with the check it relies on. */
const OPENS_FILES: Record<string, string> = {
    "app/api/admin/disputes/route.ts": "operators only",
    "app/api/app/capture-videos/route.ts": "capture_videos_v1 answers the card's owner only",
    "app/api/app/diary/route.ts": "the reader's own pages",
    "app/api/app/steps/route.ts": "the reader's own steps",
    "app/api/ark/photo/[id]/[size]/route.ts": "voyage_animal_photo_media_v1",
    "app/api/capture-images/[captureId]/card/route.ts": "captureFileAccess",
    "app/api/capture-images/[captureId]/route.ts": "operators, or respondWithCapturePhoto",
    "app/api/capture-media/[captureId]/route.ts": "captureFileAccess",
    "app/api/season/photo/[id]/[size]/route.ts": "season_photo_v1",
    "app/api/species-images/[slug]/route.ts": "captureFileAccess",
    "app/api/trial-evidence/[postId]/route.ts": "the public post names the file",
    "data/capture-videos.ts": "capture_video_public_v1 or capture_video_v1 returned the row",
    "data/direct-messages.ts": "messages read as the reader",
    "lib/capture-identity-review-server.ts": "operators only",
    "lib/capture-photo-branding.ts": "its callers have asked",
    "lib/capture-photo-response.ts": "captureFileAccess",
    "lib/capture-storage-image.ts": "the function itself"
};

test("a new place that opens stored files must be added here, with the check it relies on", () => {
    const found: string[] = [];
    const walk = (dir: string) => {
        for (const name of readdirSync(join(src, dir))) {
            const file = dir ? `${dir}/${name}` : name;
            if (statSync(join(src, file)).isDirectory()) walk(file);
            else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && /\b(?:createSignedStorageUrl|fetchStoredFile)\b/.test(read(file))) found.push(file);
        }
    };
    walk("");
    assert.deepEqual(found.sort(), Object.keys(OPENS_FILES).sort());
});
