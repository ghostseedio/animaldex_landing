/**
 * An owner-approved batch of Ark moment clips, already rendered (`ark-moments.mts`), uploaded as queued drafts: the
 * auto-share runner publishes them in this order at the day's slots (`ark-clips/auto-publish.ts`: `arkQueue`,
 * `SOCIAL_ARK_MOMENTS_SLOTS`), never stale. Each clip is its render's JSON (plan and marks) beside its MP4 and poster.
 *
 *   npx tsx --tsconfig scripts/tsconfig.scripts.json --env-file=.env scripts/ark-moments-queue.mts \
 *     <clip>.json [<clip>.json …] [--dry]
 *
 * The order given is the queue order (1 first). Nothing is posted by this script: posting is the runner's, behind
 * SOCIAL_ARK_MOMENTS_PER_DAY and the timer.
 */
import {existsSync, readFileSync} from "node:fs";
import {parseArgs} from "node:util";
import {execFileSync} from "node:child_process";

const {values, positionals} = parseArgs({allowPositionals: true, options: {dry: {type: "boolean", default: false}}});
if (!positionals.length) throw new Error("Give the clips' JSON files, in queue order");

const seconds = (mp4: string) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", mp4], {encoding: "utf8"}).trim());

const {uploadArkClip} = await import("@/lib/ark-clips/publish");
let queue = 0;
for (const json of positionals) {
    queue++;
    const mp4 = json.replace(/\.json$/, ".mp4");
    const jpg = json.replace(/\.json$/, ".jpg");
    for (const file of [json, mp4, jpg]) if (!existsSync(file)) throw new Error(`Missing ${file}`);
    const clip = JSON.parse(readFileSync(json, "utf8")) as {plan: Parameters<typeof uploadArkClip>[0]["plan"]; marks: Parameters<typeof uploadArkClip>[0]["marks"]};
    const length = seconds(mp4);
    console.log(`${queue}. ${clip.plan.slug} (${length.toFixed(1)} s)${values.dry ? " [dry]" : ""}`);
    if (values.dry) continue;
    const row = await uploadArkClip({plan: clip.plan, marks: clip.marks, videoPath: mp4, posterPath: jpg, seconds: length, queue});
    console.log(`   queued draft admin_content_videos ${row.id}`);
}
