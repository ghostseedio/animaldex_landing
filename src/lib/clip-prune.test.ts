import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import {publicFileIsThere} from "@/lib/capture-video-page";
// @ts-ignore plain module of the clip job
import {namesToDelete, publishedClipUrls} from "../../scripts/ark-moment-clips/prune.mjs";

const B = "ark-moment-clips";
const url = (path: string) => `https://x.supabase.co/storage/v1/object/public/${B}/${path}`;

test("an old folder keeps the files of published public moments", () => {
    const names = ["d/a-1.mp4", "d/a-1.jpg", "d/a-1.words.json", "d/b-2.mp4", "d/b-2.jpg"];
    assert.deepEqual(namesToDelete(names, [url("d/a-1.mp4"), url("d/a-1.jpg"), null], B), ["d/b-2.mp4", "d/b-2.jpg"]);
    assert.deepEqual(namesToDelete(names, [], B), names);
});

test("nothing is deleted when the published moments cannot be read", async () => {
    await assert.rejects(publishedClipUrls("https://x", {}, async () => new Response("no", {status: 500})));
    const job = readFileSync(join(process.cwd(), "scripts/ark-moment-clips/record.mjs"), "utf8");
    assert.ok(job.indexOf("await publishedClipUrls(") < job.indexOf('method: "DELETE"'));
    assert.match(job, /prefixes: names/);
});

test("a video page or sitemap entry needs its file", async () => {
    const answer = (status: number) => async () => new Response(null, {status});
    assert.equal(await publicFileIsThere("https://x/a.mp4", answer(200)), true);
    assert.equal(await publicFileIsThere("https://x/a.mp4", answer(400)), false);
    assert.equal(await publicFileIsThere("https://x/a.mp4", answer(503)), true);
    assert.equal(await publicFileIsThere("https://x/a.mp4", async () => { throw new Error("slow"); }), true);
});

test("the check for the film does not turn the stored video page into an error", async () => {
    let asked: RequestInit | undefined;
    await publicFileIsThere("https://x/a.mp4", async (_url, init) => { asked = init; return new Response(null); });
    assert.equal(asked?.method, "HEAD");
    assert.equal(asked?.cache, undefined, "a no-store request while a stored page is drawn makes Next answer 500");
    const page = readFileSync(join(process.cwd(), "src/app/[locale]/(composited)/videos/ark-moment/[id]/page.tsx"), "utf8");
    assert.equal(asked?.next?.revalidate, Number(page.match(/export const revalidate = (\d+);/)?.[1]));
});
