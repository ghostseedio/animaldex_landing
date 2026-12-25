/* eslint-disable @next/next/no-img-element -- rendered by Satori into a PNG overlay, not served as HTML */
import {readFile} from "node:fs/promises";
import path from "node:path";
import React from "react";
import satori from "satori";
import sharp from "sharp";
import {brandedPhotoSize, creditFontSize, creditParts, smallCopyCreditScale} from "@/lib/capture-photo-credit";

/**
 * The branded copy of a capture photo (owner 12-11): the photo with a credit
 * pill, "<logo> @username · animaldex.app", bottom left, and a faint diagonal
 * "animaldex.app" across it. Served in place of the raw storage file wherever
 * someone else's photo is shown full-size on the web, so "Save image" and a
 * scraper both come away with a picture that names its photographer.
 *
 * The overlays are laid out with Satori (text becomes paths, so no font has to
 * be installed on the server) and rasterised by sharp, as the share cards are.
 * This file is the picture work only (no network, so it is testable);
 * capture-photo-branding.ts fetches, caches and queues it.
 */

const PUBLIC_DIR = path.join(process.cwd(), "public");
const JPEG_QUALITY = 84;

type OverlayFont = {name: string; data: Buffer; weight: 400 | 500 | 700; style: "normal"};

let fontsPromise: Promise<OverlayFont[]> | null = null;
let logoPromise: Promise<string | null> | null = null;
let tilePromise: Promise<Buffer> | null = null;

function loadFonts() {
    fontsPromise ??= Promise.all([
        readFile(path.join(PUBLIC_DIR, "og-fonts/Onest-Medium.woff")),
        readFile(path.join(PUBLIC_DIR, "og-fonts/Onest-Bold.woff")),
        readFile(path.join(PUBLIC_DIR, "og-fonts/NotoSans-Regular.ttf"))
    ]).then(([medium, bold, noto]): OverlayFont[] => [
        {name: "Onest", data: medium, weight: 500, style: "normal"},
        {name: "Onest", data: bold, weight: 700, style: "normal"},
        {name: "Noto Sans", data: noto, weight: 400, style: "normal"}
    ]).catch((error) => {
        fontsPromise = null;
        throw error;
    });
    return fontsPromise;
}

/** The app's mark, as a PNG data URI Satori can draw. Null when the file is missing: the credit then goes without it. */
function loadLogo() {
    logoPromise ??= readFile(path.join(PUBLIC_DIR, "images/logo.webp"))
        .then((file) => sharp(file).resize({width: 96, height: 96, fit: "contain", background: {r: 0, g: 0, b: 0, alpha: 0}}).png().toBuffer())
        .then((png) => `data:image/png;base64,${png.toString("base64")}`)
        .catch(() => null);
    return logoPromise;
}

async function svgToPng(svg: string) {
    return sharp(Buffer.from(svg)).png({compressionLevel: 9}).toBuffer();
}

/** The credit band: a soft shade along the bottom edge with the pill on it. Exactly `width` wide, so it composites at left 0. */
async function renderCreditBand(width: number, username: string | null) {
    const [fonts, logo] = await Promise.all([loadFonts(), loadLogo()]);
    const fontSize = creditFontSize(width);
    const mark = Math.round(fontSize * 1.5);
    const margin = Math.round(fontSize * 0.8);
    const bandHeight = Math.round(fontSize * 5.2);
    const {who, where} = creditParts(username);

    const element = (
        <div
            style={{
                width: "100%",
                height: "100%",
                display: "flex",
                alignItems: "flex-end",
                justifyContent: "flex-start",
                padding: margin,
                fontFamily: "Onest, Noto Sans",
                background: "linear-gradient(to top, rgba(2,8,4,0.55), rgba(2,8,4,0))"
            }}
        >
            <div
                style={{
                    display: "flex",
                    alignItems: "center",
                    gap: Math.round(fontSize * 0.5),
                    padding: `${Math.round(fontSize * 0.34)}px ${Math.round(fontSize * 0.8)}px ${Math.round(fontSize * 0.34)}px ${Math.round(fontSize * 0.34)}px`,
                    borderRadius: 999,
                    background: "rgba(6,12,8,0.66)",
                    border: "1px solid rgba(255,255,255,0.22)",
                    color: "#ffffff",
                    fontSize,
                    fontWeight: 700
                }}
            >
                {logo ? <img alt="" src={logo} width={mark} height={mark} style={{borderRadius: Math.round(mark * 0.26)}} /> : null}
                <div style={{display: "flex", maxWidth: Math.round(width * 0.62), whiteSpace: "nowrap"}}>{who}</div>
                <div style={{display: "flex", fontWeight: 500, color: "rgba(255,255,255,0.74)", whiteSpace: "nowrap"}}>{where}</div>
            </div>
        </div>
    );
    const svg = await satori(element, {width, height: bandHeight, fonts});
    return {png: await svgToPng(svg), height: bandHeight};
}

/** One tile of the faint diagonal pattern, rotated, on a transparent ground. The same for every photo. */
function loadWatermarkTile() {
    tilePromise ??= (async () => {
        const fonts = await loadFonts();
        const element = (
            <div
                style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontFamily: "Onest, Noto Sans",
                    fontSize: 30,
                    fontWeight: 700,
                    color: "rgba(255,255,255,0.18)",
                    textShadow: "0 1px 3px rgba(0,0,0,0.38)"
                }}
            >
                animaldex.app
            </div>
        );
        const svg = await satori(element, {width: 330, height: 190, fonts});
        const flat = await svgToPng(svg);
        return sharp(flat).rotate(-26, {background: {r: 0, g: 0, b: 0, alpha: 0}}).png({compressionLevel: 9}).toBuffer();
    })().catch((error) => {
        tilePromise = null;
        throw error;
    });
    return tilePromise;
}

type Band = {png: Buffer; height: number};
/** The last bands drawn for small copies: one profile's pictures carry the same name at two or three widths. */
const smallBands = new Map<string, Promise<Band>>();
const MAX_SMALL_BANDS = 60;

/** The credit band of the full photo, shrunk to a small copy's width. */
function loadSmallBand(width: number, scale: number, username: string | null): Promise<Band> {
    const fullWidth = Math.round(width * scale);
    const key = `${width}|${fullWidth}|${username ?? ""}`;
    const known = smallBands.get(key);
    if (known) return known;
    const made = renderCreditBand(fullWidth, username).then(async (band) => {
        const height = Math.max(1, Math.round(band.height / scale));
        return {png: await sharp(band.png).resize({width, height, fit: "fill"}).png().toBuffer(), height};
    });
    smallBands.set(key, made);
    made.catch(() => smallBands.delete(key));
    const oldest = smallBands.keys().next().value as string | undefined;
    if (smallBands.size > MAX_SMALL_BANDS && oldest !== undefined) smallBands.delete(oldest);
    return made;
}

/** The pattern's tile, shrunk as much as the photo was. */
async function loadSmallTile(scale: number) {
    const tile = await loadWatermarkTile();
    const {width = 1} = await sharp(tile).metadata();
    return sharp(tile).resize({width: Math.max(1, Math.round(width / scale))}).png().toBuffer();
}

/**
 * `source` (any image format sharp reads) as a JPEG with the credit on it.
 * Orientation is applied and metadata (location, camera) is dropped, which a
 * re-encode does by default. `smallCopy`: the source is a small copy of the photo, so the credit is as much smaller.
 */
export async function brandCapturePhoto(source: Buffer, username: string | null, options: {smallCopy?: boolean} = {}): Promise<Buffer> {
    const meta = await sharp(source, {failOn: "none"}).metadata();
    const rotated = (meta.orientation ?? 1) >= 5;
    const size = brandedPhotoSize(rotated ? meta.height ?? 0 : meta.width ?? 0, rotated ? meta.width ?? 0 : meta.height ?? 0);
    if (!size) throw new Error("Not a readable image");

    const scale = options.smallCopy ? smallCopyCreditScale(size.width, size.height) : 1;
    const [band, tile] = scale > 1
        ? await Promise.all([loadSmallBand(size.width, scale, username), loadSmallTile(scale)])
        : await Promise.all([renderCreditBand(size.width, username), loadWatermarkTile()]);
    const layers: sharp.OverlayOptions[] = [{input: tile, tile: true, blend: "over"}];
    // A photo shorter than the band (a thin panorama) gets the credit from the top instead.
    layers.push({input: band.png, left: 0, top: band.height < size.height ? size.height - band.height : 0});
    return sharp(source, {failOn: "none"})
        .rotate()
        .resize({width: size.width, height: size.height, fit: "fill"})
        .composite(layers)
        .jpeg({quality: JPEG_QUALITY, progressive: true})
        .toBuffer();
}
