import {test} from "node:test";
import assert from "node:assert/strict";
import {publishers} from "./social/publishers";
import {buildTikTokPostBody} from "./social/zernio-core";
import type {PublishRequest, SocialConnection, SocialPostOptions, TikTokPostOptions} from "./social/types";

// The AI-content disclosure on the daily Ark story posts (coordinator 12-12): YouTube's status.containsSyntheticMedia
// (set from SocialPostOptions.syntheticMedia, which the queue's post-next-q.mts stamps on every item with a generated
// opener) and TikTok's videoMadeWithAi (from tiktok.madeWithAi). These tests keep a rebuild from silently dropping them.

const connection: SocialConnection = {platform: "youtube", accountId: "chan", accountName: "AnimalDex", accessToken: "test-token", refreshToken: null, expiresAt: null, scopes: null};

function request(options: SocialPostOptions | null, mode: PublishRequest["mode"] = "post"): PublishRequest {
    return {video: Buffer.from("not a real video"), videoUrl: "https://cdn.example/v.mp4", caption: "A true story.", title: "Ark story", mode, options};
}

/** Runs the YouTube publisher against a stubbed fetch and returns the metadata JSON it sent to start the upload. */
async function youtubeMetadata(options: SocialPostOptions | null, mode: PublishRequest["mode"] = "post") {
    const real = globalThis.fetch;
    const calls: {url: string; init?: RequestInit}[] = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        calls.push({url, init});
        if (url.includes("uploadType=resumable")) return new Response("{}", {status: 200, headers: {location: "https://upload.example/session/1"}});
        return new Response(JSON.stringify({id: "vid123"}), {status: 200, headers: {"content-type": "application/json"}});
    }) as typeof fetch;
    try {
        const result = await publishers.youtube(connection, request(options, mode));
        assert.equal(result.externalId, "vid123");
        const start = calls.find((call) => call.url.includes("uploadType=resumable"));
        assert.ok(start, "the upload start request was sent");
        assert.equal((start.init?.headers as Record<string, string>).Authorization, "Bearer test-token");
        return JSON.parse(String(start.init?.body)) as {snippet: Record<string, unknown>; status: Record<string, unknown>};
    } finally {
        globalThis.fetch = real;
    }
}

test("YouTube: an Ark story item (syntheticMedia) is uploaded with status.containsSyntheticMedia true", async () => {
    const metadata = await youtubeMetadata({syntheticMedia: true, auto: true, format: "ark-story"});
    assert.equal(metadata.status.containsSyntheticMedia, true);
    assert.equal(metadata.status.privacyStatus, "public");
    assert.equal(metadata.status.selfDeclaredMadeForKids, false);
});

test("YouTube: the disclosure also rides a draft (private) upload", async () => {
    const metadata = await youtubeMetadata({syntheticMedia: true}, "draft");
    assert.equal(metadata.status.containsSyntheticMedia, true);
    assert.equal(metadata.status.privacyStatus, "private");
});

test("YouTube: a video with no generated footage does not claim synthetic media", async () => {
    for (const options of [null, {}, {syntheticMedia: false}, {auto: true}] as (SocialPostOptions | null)[]) {
        const metadata = await youtubeMetadata(options);
        assert.equal("containsSyntheticMedia" in metadata.status, false, JSON.stringify(options));
    }
});

test("TikTok: the AI label (videoMadeWithAi) follows tiktok.madeWithAi, on for Ark story items and off when the item has none", () => {
    const base: TikTokPostOptions = {
        privacyLevel: "PUBLIC_TO_EVERYONE", allowComment: true, allowDuet: true, allowStitch: true,
        brandOrganic: false, brandContent: false, madeWithAi: true, previewConfirmed: true
    };
    const settings = (madeWithAi: boolean) => (buildTikTokPostBody({videoUrl: "https://cdn.example/v.mp4", caption: "c", options: {...base, madeWithAi}}, "acc_1") as any).tiktokSettings;
    assert.equal(settings(true).videoMadeWithAi, true);
    assert.equal(settings(false).videoMadeWithAi, false);
});
