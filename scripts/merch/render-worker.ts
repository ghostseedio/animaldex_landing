/**
 * T-shirt render worker (lane C34-MERCH). Claims pending tees from the database (merch_render_claim_v1), renders the
 * Dex Entry print + mockup for every shirt colour, uploads them (print files → private bucket merch-print, mockups →
 * public bucket merch-mockups) and reports back (merch_render_done_v1), which decides live / review / skipped.
 *
 *   npx tsx scripts/merch/render-worker.ts [--limit 10] [--dry-run]
 *
 * Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (service role: never ship this to a browser).
 *      MERCH_VISION_BIN (optional): path to the Apple Vision checker (macOS only; source in
 *      scripts/merch/vision-check.swift, build: swiftc -O vision-check.swift -o vision-check). It finds human faces and
 *      the subject's focus point. Without it every tee waits in 'review' until an admin approves it in /admin/merch.
 *
 * The daily candidate sync runs in the database (pg_cron merch-sync-daily, 02:23 UTC); run this worker after it
 * (e.g. a launchd/systemd timer at 02:40 UTC). It is light: ~3 s per colour per tee.
 */
import {execFileSync} from "node:child_process";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import path from "node:path";
import sharp from "sharp";
import {
    dexEntryQrUrl,
    renderDexEntryBack,
    renderDexEntryFront,
    renderDexEntryMockup,
    TEE_COLORS,
    type TeeColor
} from "@/lib/merch/dex-entry";

type Claim = {
    product_id: string;
    capture_id: string;
    username: string | null;
    species_name: string | null;
    dex_number: number | null;
    lesson_name: string | null;
    lesson_line: string | null;
    photo_bucket: string | null;
    photo_path: string | null;
    art_version: number;
    colors: string[];
};

const args = process.argv.slice(2);
const LIMIT = Number(args[args.indexOf("--limit") + 1]) || 10;
const DRY = args.includes("--dry-run");
const URL_ = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const VISION = process.env.MERCH_VISION_BIN ?? "";

function headers(extra: Record<string, string> = {}) {
    return {apikey: KEY, Authorization: `Bearer ${KEY}`, ...extra};
}

async function rpc<T>(name: string, body: Record<string, unknown>): Promise<T> {
    const res = await fetch(`${URL_}/rest/v1/rpc/${name}`, {
        method: "POST",
        headers: headers({"Content-Type": "application/json"}),
        body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error(`${name} ${res.status} ${await res.text()}`);
    return (await res.json()) as T;
}

async function download(bucket: string, objectPath: string): Promise<Buffer> {
    const res = await fetch(`${URL_}/storage/v1/object/${bucket}/${objectPath.split("/").map(encodeURIComponent).join("/")}`, {headers: headers()});
    if (!res.ok) throw new Error(`download ${bucket}/${objectPath} ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
}

async function upload(bucket: string, objectPath: string, body: Buffer, contentType: string) {
    if (DRY) return;
    const res = await fetch(`${URL_}/storage/v1/object/${bucket}/${objectPath}`, {
        method: "POST",
        headers: headers({"Content-Type": contentType, "x-upsert": "true", "Cache-Control": "max-age=31536000"}),
        body
    });
    if (!res.ok) throw new Error(`upload ${bucket}/${objectPath} ${res.status} ${await res.text()}`);
}

type Vision = {faces: number; focus: {x: number; y: number} | null} | null;
function visionCheck(photo: Buffer): Vision {
    if (!VISION) return null;
    const dir = mkdtempSync(path.join(tmpdir(), "merch-"));
    try {
        const file = path.join(dir, "photo.jpg");
        writeFileSync(file, photo);
        const out = execFileSync(VISION, [file], {encoding: "utf8", timeout: 60_000}).trim();
        const parsed = JSON.parse(out) as {faces?: number; humans?: number; focus?: {x: number; y: number} | null; error?: string};
        if (parsed.error) return null;
        return {faces: parsed.faces ?? 0, focus: parsed.focus ?? null};
    } catch {
        return null;
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
}

const backCache = new Map<string, string>();
async function backPath(color: TeeColor, artVersion: number) {
    const key = `${color}:${artVersion}`;
    const hit = backCache.get(key);
    if (hit) return hit;
    const objectPath = `back/v${artVersion}/${color}-nape.png`;
    const back = await renderDexEntryBack({color});
    await upload("merch-print", objectPath, back.png, "image/png");
    backCache.set(key, objectPath);
    return objectPath;
}

async function renderOne(claim: Claim) {
    if (!claim.photo_bucket || !claim.photo_path) throw new Error("no_photo");
    const photo = await download(claim.photo_bucket, claim.photo_path);
    const vision = visionCheck(photo);
    const faceCheck = vision === null ? "unchecked" : vision.faces > 0 ? "faces" : "clear";
    const files: Record<string, {print_path: string; back_path: string; mockup_path: string}> = {};
    let stats = {sourceWidth: 0, sourceHeight: 0, cropLongEdge: 0, effectiveDpi: 0};
    const colors = TEE_COLORS.filter((c) => claim.colors.includes(c));
    if (faceCheck !== "faces") {
        for (const color of colors) {
            const front = await renderDexEntryFront({
                photo,
                speciesName: claim.species_name ?? "Animal",
                dexNumber: claim.dex_number,
                lessonName: claim.lesson_name,
                lessonLine: claim.lesson_line,
                qrUrl: dexEntryQrUrl(claim.capture_id),
                username: claim.username,
                color,
                focus: vision?.focus ?? null
            });
            stats = front.photo;
            const base = `${claim.capture_id}/v${claim.art_version}`;
            const printPath = `${base}/${color}-front.png`;
            const mockupPath = `${base}/${color}.jpg`;
            const mockup = await sharp(await renderDexEntryMockup(front.png, {color, size: 1400})).flatten({background: "#E8E9E4"}).jpeg({quality: 84, mozjpeg: true}).toBuffer();
            await upload("merch-print", printPath, front.png, "image/png");
            await upload("merch-mockups", mockupPath, mockup, "image/jpeg");
            files[color] = {print_path: printPath, back_path: await backPath(color, claim.art_version), mockup_path: mockupPath};
        }
    }
    if (DRY) {
        console.log("[dry-run]", claim.capture_id, faceCheck, stats, Object.keys(files));
        return;
    }
    const status = await rpc<string>("merch_render_done_v1", {
        p_product_id: claim.product_id,
        p_files: files,
        p_face_check: faceCheck,
        p_source_long_edge: Math.max(stats.sourceWidth, stats.sourceHeight),
        p_crop_long_edge: stats.cropLongEdge,
        p_effective_dpi: stats.effectiveDpi,
        p_art_version: claim.art_version
    });
    console.log(claim.capture_id, claim.species_name, "→", status, `(${faceCheck}, crop ${stats.cropLongEdge}px)`);
}

(async () => {
    if (!URL_ || !KEY) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
    if (DRY) console.log("dry run: nothing is uploaded; claimed tees go back to pending in 30 min");
    const claims = await rpc<Claim[]>("merch_render_claim_v1", {p_limit: LIMIT});
    console.log(`claimed ${claims.length}`);
    for (const claim of claims) {
        try {
            await renderOne(claim);
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            console.error(claim.capture_id, "failed:", message);
            if (!DRY) await rpc("merch_render_failed_v1", {p_product_id: claim.product_id, p_error: message}).catch(() => undefined);
        }
    }
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
