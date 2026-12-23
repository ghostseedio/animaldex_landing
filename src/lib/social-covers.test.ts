import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {coverSpecFor, prepareCover} from "./social/cover";
import {publishers, setYouTubeCover} from "./social/publishers";
import {buildTikTokPostBody} from "./social/zernio-core";
import type {PublishRequest, SocialConnection, SocialCover, TikTokPostOptions} from "./social/types";

// The chosen cover of a short (owner 12-23). Fake providers only: nothing here reaches the network.
// The rule under test: a cover that fails is reported, and never fails or repeats the post.

const connection: SocialConnection = {platform: "instagram", accountId: "acct", accountName: "AnimalDex", accessToken: "test-token", refreshToken: null, expiresAt: null, scopes: null};
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
type Call = {url: string; init?: RequestInit};

async function withFetch<T>(answer: (url: string, init?: RequestInit) => Response, run: (calls: Call[]) => Promise<T>) {
    const real = globalThis.fetch;
    const calls: Call[] = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        calls.push({url: String(input), init});
        return answer(String(input), init);
    }) as typeof fetch;
    try {
        return await run(calls);
    } finally {
        globalThis.fetch = real;
    }
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status});

/** A fake Instagram; `refuse` says which containers it rejects or cannot process, by their parameters. */
async function reel(cover: SocialCover | undefined, refuse: {create?: (p: URLSearchParams) => boolean; process?: (p: URLSearchParams) => boolean} = {}) {
    const containers: URLSearchParams[] = [];
    let publishes = 0;
    const request: PublishRequest = {video: Buffer.from("v"), videoUrl: "https://cdn.example/v.mp4", caption: "c", title: "t", mode: "post", options: cover ? {cover} : null};
    const result = await withFetch((url, init) => {
        if (url.endsWith("/media")) {
            const params = new URLSearchParams(String(init?.body));
            if (refuse.create?.(params)) return json({error: {message: "bad cover"}}, 400);
            containers.push(params);
            return json({id: `c${containers.length - 1}`});
        }
        if (url.endsWith("/media_publish")) { publishes += 1; return json({id: "media1"}); }
        if (url.includes("fields=permalink")) return json({permalink: "https://instagram.example/reel/1"});
        const id = Number(/\/c(\d+)\?/.exec(url)![1]);
        return json({status_code: refuse.process?.(containers[id]) ? "ERROR" : "FINISHED"});
    }, () => publishers.instagram(connection, request));
    return {result, containers, publishes};
}

test("Instagram: a cover image is sent as cover_url, a second as thumb_offset in ms, none as before", async () => {
    const image = await reel({imageUrl: "https://cdn.example/c.jpg", offsetMs: 3500});
    assert.equal(image.containers[0].get("cover_url"), "https://cdn.example/c.jpg");
    assert.equal(image.containers[0].has("thumb_offset"), false);
    assert.equal((await reel({offsetMs: 3500})).containers[0].get("thumb_offset"), "3500");
    const plain = await reel(undefined);
    assert.deepEqual([...plain.containers[0].keys()], ["media_type", "video_url", "caption", "share_to_feed", "access_token"]);
    assert.equal("coverError" in plain.result, false);
});

test("Instagram: a refused or unprocessable cover posts the Reel once, without it, and says so", async () => {
    const withCover = (p: URLSearchParams) => p.has("cover_url");
    for (const refuse of [{create: withCover}, {process: withCover}]) {
        const {result, containers, publishes} = await reel({imageUrl: "https://cdn.example/c.jpg"}, refuse);
        assert.equal(publishes, 1);
        assert.equal(result.externalId, "media1");
        assert.equal(containers.at(-1)!.has("cover_url"), false);
        assert.match(result.coverError!, /cover/);
    }
});

test("YouTube: the thumbnail is set only after processing has succeeded", async () => {
    let polls = 0;
    await withFetch((url) => {
        if (url.includes("part=processingDetails")) return json({items: [{processingDetails: {processingStatus: ++polls < 3 ? "processing" : "succeeded"}}]});
        if (url.includes("thumbnails/set")) { assert.equal(polls, 3); return json({}); }
        return new Response(new Uint8Array(JPEG));
    }, async (calls) => {
        assert.equal(await setYouTubeCover(connection, "vid1", "https://cdn.example/c.jpg", 1), null);
        const set = calls.filter((c) => c.url.includes("thumbnails/set?videoId=vid1"));
        assert.equal(set.length, 1);
    });
});

test("YouTube: a failed thumbnail or processing returns the reason and never throws", async () => {
    const succeeded = json.bind(null, {items: [{processingDetails: {processingStatus: "succeeded"}}]});
    await withFetch((url) => url.includes("thumbnails/set") ? json({error: "forbidden"}, 403) : url.includes("part=") ? succeeded() : new Response(new Uint8Array(JPEG)), async () => {
        assert.match((await setYouTubeCover(connection, "vid1", "https://cdn.example/c.jpg", 1))!, /403/);
    });
    await withFetch(() => json({items: [{processingDetails: {processingStatus: "failed"}}]}), async (calls) => {
        assert.match((await setYouTubeCover(connection, "vid1", "https://cdn.example/c.jpg", 1))!, /processing failed/);
        assert.equal(calls.length, 1);
    });
    await withFetch(() => json({items: [{processingDetails: {processingStatus: "processing"}}]}), async () => {
        assert.match((await setYouTubeCover(connection, "vid1", "https://cdn.example/c.jpg", 1, 10))!, /timed out/);
    });
});

test("TikTok: video_cover_timestamp_ms and video_cover_image_url sit in tiktokSettings; no cover adds neither", () => {
    const options: TikTokPostOptions = {privacyLevel: "PUBLIC_TO_EVERYONE", allowComment: true, allowDuet: true, allowStitch: true, brandOrganic: false, brandContent: false, madeWithAi: true, previewConfirmed: true};
    const settings = (cover?: SocialCover) => buildTikTokPostBody({videoUrl: "https://cdn.example/v.mp4", caption: "c", options, cover}, "acc").tiktokSettings;
    const both = settings({offsetMs: 0, imageUrl: "https://cdn.example/c.jpg"});
    assert.equal(both.video_cover_timestamp_ms, 0);
    assert.equal(both.video_cover_image_url, "https://cdn.example/c.jpg");
    assert.equal(Object.keys(settings()).some((key) => key.startsWith("video_cover")), false);
});

test("caption.json: top-level fields apply to every platform and covers.<platform> replaces them", () => {
    assert.equal(coverSpecFor({}, "youtube"), null);
    const item = {thumbnail: "t.jpg", thumbnailAtSeconds: 4, covers: {tiktok: 7, instagram: "ig.jpg"}};
    assert.deepEqual(coverSpecFor(item, "youtube"), {file: "t.jpg", second: 4});
    assert.deepEqual(coverSpecFor(item, "tiktok"), {second: 7});
    assert.deepEqual(coverSpecFor(item, "instagram"), {file: "ig.jpg"});
});

test("preparing a cover: frames for YouTube, offsets for the others, and a reason instead of a throw", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "cover-test-"));
    try {
        await writeFile(path.join(dir, "t.jpg"), JPEG);
        const cut: (number | null)[] = [];
        const deps = {
            upload: async (_: Buffer, name: string) => `https://cdn.example/${name}`,
            toJpeg: async (_: string, output: string, second: number | null) => { cut.push(second); await writeFile(output, JPEG); }
        };
        const prepare = (platform: "youtube" | "tiktok" | "instagram", spec: object, override = deps) => prepareCover(platform, spec, dir, "v.mp4", 30, override);
        assert.deepEqual(await prepare("youtube", {second: 4}), {cover: {imageUrl: "https://cdn.example/cover-youtube.jpg"}, error: null});
        assert.deepEqual(await prepare("tiktok", {second: 2.5}), {cover: {offsetMs: 2500}, error: null});
        assert.deepEqual(await prepare("instagram", {file: "t.jpg", second: 1}), {cover: {offsetMs: 1000, imageUrl: "https://cdn.example/cover-instagram.jpg"}, error: null});
        assert.deepEqual(cut, [4]);
        assert.match((await prepare("youtube", {file: "none.jpg"})).error!, /missing/);
        assert.match((await prepare("tiktok", {second: 31})).error!, /not inside/);
        const failing = {...deps, upload: async () => { throw new Error("storage down"); }};
        assert.deepEqual(await prepare("tiktok", {file: "t.jpg", second: 1}, failing), {cover: {offsetMs: 1000}, error: "cover image not used: storage down"});
    } finally {
        await rm(dir, {recursive: true, force: true});
    }
});
