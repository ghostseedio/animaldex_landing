import {readFile} from "node:fs/promises";
import path from "node:path";
import React from "react";
import satori from "satori";
import sharp from "sharp";
import {fitSize, readFontMetrics, textWidth, wrapLines, type FontMetrics} from "@/lib/merch/font-metrics";
import {encodeQr, qrPath} from "@/lib/merch/qr";

/**
 * "Dex Entry" T-shirt artwork (design 04), generated per capture.
 *
 * Front: a lime card frame with the capture photo as a rounded full-width panel, the species name, its Lesson
 * (name + line), the dex number, a QR to the capture's public page and the app line, plus "Photo by @user".
 * Transparent outside the strokes and type, so the black tee shows through (DTG white underbase only where ink is).
 * Back: the brand primary lockup with the motto, sized for a nape print.
 *
 * Everything is drawn from data; no template image. Text is laid out with real font metrics and drawn by Satori
 * as paths, so the output does not depend on fonts installed on the render host.
 */

export const DEX_ENTRY_DPI = 300;
/** 28 cm wide at 300 dpi. 3300 x 4800 px = 27.9 x 40.6 cm = a full 11 x 16 in DTG front area. */
export const FRONT_W = 3300;
export const FRONT_H = 4800;
/** 15 cm nape print. */
export const BACK_W = 1772;

export const MERCH_COLORS = {
    lime: "#B6F23C",
    paleLime: "#EAFBC8",
    darkGreen: "#0C2A16",
    deepGreen: "#14532D",
    offWhite: "#E6EBE1",
    muted: "#A9B4A2",
    white: "#FFFFFF"
} as const;

/** Shirt colours on sale (owner 12-11: black, white, forest green). */
export const TEE_COLORS = ["black", "white", "forest"] as const;
export type TeeColor = (typeof TEE_COLORS)[number];
export const TEE_HEX: Record<TeeColor, string> = {black: "#111312", white: "#FFFFFF", forest: "#12351F"};

/** Ink colours per shirt. Dark shirts print lime + white (white underbase); the white shirt prints deep greens. The QR patch stays pale lime on all. */
export type DexEntryPalette = {frame: string; label: string; number: string; name: string; rule: string; lessonLabel: string; lessonName: string; quote: string; appLine: string; url: string; pill: string; credit: string; qrPatch: string; qrInk: string; motto: string};
export function dexEntryPalette(color: TeeColor): DexEntryPalette {
    const c = MERCH_COLORS;
    if (color === "white") {
        return {frame: c.deepGreen, label: c.deepGreen, number: "#5C6B59", name: c.darkGreen, rule: c.deepGreen, lessonLabel: "#5C6B59", lessonName: c.darkGreen, quote: c.deepGreen, appLine: c.darkGreen, url: c.deepGreen, pill: c.darkGreen, credit: "#5C6B59", qrPatch: c.paleLime, qrInk: c.darkGreen, motto: c.darkGreen};
    }
    return {frame: c.lime, label: c.lime, number: c.muted, name: c.white, rule: c.lime, lessonLabel: c.muted, lessonName: c.white, quote: c.lime, appLine: c.offWhite, url: c.lime, pill: c.offWhite, credit: c.muted, qrPatch: c.paleLime, qrInk: c.darkGreen, motto: c.offWhite};
}

const MERCH_DIR = path.join(process.cwd(), "src/lib/merch");
const FONT_FILES = {
    medium: "Barlow-Medium.ttf",
    semiBold: "Barlow-SemiBold.ttf",
    bold: "Barlow-Bold.ttf",
    condBoldItalic: "BarlowSemiCondensed-BoldItalic.ttf",
    condExtraBoldItalic: "BarlowSemiCondensed-ExtraBoldItalic.ttf"
} as const;
type FontKey = keyof typeof FONT_FILES;

type LoadedFonts = {
    satori: {name: string; data: Buffer; weight: 500 | 600 | 700 | 800; style: "normal" | "italic"}[];
    metrics: Record<FontKey, FontMetrics>;
};
let fontsPromise: Promise<LoadedFonts> | null = null;

export function loadMerchFonts(dir = MERCH_DIR): Promise<LoadedFonts> {
    if (fontsPromise) return fontsPromise;
    const loading: Promise<LoadedFonts> = (async (): Promise<LoadedFonts> => {
        const entries = await Promise.all(
            (Object.keys(FONT_FILES) as FontKey[]).map(async (key) => [key, await readFile(path.join(dir, "fonts", FONT_FILES[key]))] as const)
        );
        const data = Object.fromEntries(entries) as Record<FontKey, Buffer>;
        return {
            satori: [
                {name: "Barlow", data: data.medium, weight: 500, style: "normal"},
                {name: "Barlow", data: data.semiBold, weight: 600, style: "normal"},
                {name: "Barlow", data: data.bold, weight: 700, style: "normal"},
                {name: "BarlowSC", data: data.condBoldItalic, weight: 700, style: "italic"},
                {name: "BarlowSC", data: data.condExtraBoldItalic, weight: 800, style: "italic"}
            ],
            metrics: Object.fromEntries(entries.map(([key, buf]) => [key, readFontMetrics(buf)])) as Record<FontKey, FontMetrics>
        };
    })().catch((error: unknown) => {
        fontsPromise = null;
        throw error;
    });
    fontsPromise = loading;
    return loading;
}

export type DexEntryInput = {
    /** Original capture photo bytes (any format sharp reads). */
    photo: Buffer;
    speciesName: string;
    dexNumber: number | null;
    /** The species' Lesson title (species_behavior_principles.principle_name). */
    lessonName: string | null;
    /** The species' Lesson line (species_behavior_principles.short_motto). */
    lessonLine: string | null;
    /** Absolute URL the QR opens (the capture's public page, with utm). */
    qrUrl: string;
    /** Photographer's public username, without "@". */
    username: string | null;
    /** Shirt colour the print is made for (default black). */
    color?: TeeColor;
    /** Subject centre in the photo (0..1, top-left origin), e.g. from Apple Vision saliency. Default: centre. */
    focus?: {x: number; y: number} | null;
};

export type DexEntryPhotoStats = {
    sourceWidth: number;
    sourceHeight: number;
    /** Long edge of the part of the photo that lands in the panel, in source pixels. */
    cropLongEdge: number;
    /** Source pixels per inch at print size across the panel width. */
    effectiveDpi: number;
};

export type DexEntryFront = {png: Buffer; width: number; height: number; photo: DexEntryPhotoStats};

/** Public capture page with the tee's utm (kept short so the QR stays at a low version). */
export function dexEntryQrUrl(captureId: string, origin = "https://animaldex.app") {
    return `${origin}/p/${captureId}?utm_source=tshirt&utm_medium=qr`;
}

const PAD = 190;
const INNER_W = FRONT_W - PAD * 2;
const FRAME_STROKE = 18;
const FRAME_RADIUS = 150;
const PHOTO_RADIUS = 90;
const QR_PATCH = 640; // 5.4 cm
const RULE = 10;

type Layout = {
    nameLines: string[];
    nameSize: number;
    lessonNameSize: number;
    quoteLines: string[];
    quoteSize: number;
    photo: {x: number; y: number; w: number; h: number};
    y: {header: number; credit: number; name: number; rule1: number; lessonRow: number; quote: number; rule2: number; bottom: number};
};

function quoteText(line: string) {
    return `“${line.trim().replace(/^["“]+|["”]+$/g, "")}”`;
}

function computeLayout(fonts: LoadedFonts, input: DexEntryInput): Layout {
    const m = fonts.metrics;
    const name = input.speciesName.trim().toUpperCase();
    let nameSize = fitSize(m.condExtraBoldItalic, name, INNER_W * 0.97, 260, 175);
    let nameLines = [name];
    if (nameSize === null) {
        nameSize = 190;
        nameLines = wrapLines(m.condExtraBoldItalic, name, INNER_W * 0.97, nameSize, 2) ?? [name];
        if (nameLines.length === 1) nameSize = fitSize(m.condExtraBoldItalic, name, INNER_W * 0.97, 190, 60) ?? 60;
    }

    const labelW = textWidth(m.semiBold, "LESSON", 92, 0.18);
    const lessonName = (input.lessonName ?? "").trim();
    const lessonNameSize = lessonName ? (fitSize(m.condBoldItalic, lessonName, INNER_W - labelW - 80, 128, 70) ?? 70) : 0;

    const quote = input.lessonLine ? quoteText(input.lessonLine) : "";
    let quoteSize = quote ? fitSize(m.condExtraBoldItalic, quote, INNER_W * 0.98, 200, 150) : 0;
    let quoteLines = quote ? [quote] : [];
    if (quote && quoteSize === null) {
        quoteSize = 150;
        quoteLines = wrapLines(m.condExtraBoldItalic, quote, INNER_W * 0.98, quoteSize, 2) ?? [quote];
        if (quoteLines.length === 1) quoteSize = fitSize(m.condExtraBoldItalic, quote, INNER_W * 0.98, 150, 60) ?? 60;
    }

    // Stack from the bottom up, then give the photo whatever height is left.
    const bottom = FRONT_H - PAD - QR_PATCH;
    const rule2 = bottom - 80 - RULE;
    const quoteH = quote ? quoteLines.length * (quoteSize ?? 0) * 1.08 : 0;
    const quoteY = rule2 - 70 - quoteH;
    const lessonRowH = 140;
    const lessonRow = quoteY - (quote ? 20 : 0) - lessonRowH;
    const rule1 = lessonRow - 60 - RULE;
    const nameH = nameLines.length * nameSize * 1.0;
    const nameY = rule1 - 70 - nameH;
    const creditH = 80;
    const credit = nameY - 50 - creditH;
    const header = PAD;
    const photoY = header + 130 + 70;
    const photoH = credit - 26 - photoY;

    return {
        nameLines,
        nameSize,
        lessonNameSize,
        quoteLines,
        quoteSize: quoteSize ?? 0,
        photo: {x: PAD, y: Math.round(photoY), w: INNER_W, h: Math.round(photoH)},
        y: {header, credit, name: nameY, rule1, lessonRow, quote: quoteY, rule2, bottom}
    };
}

const abs = (style: React.CSSProperties): React.CSSProperties => ({position: "absolute", display: "flex", ...style});

function frontElement(input: DexEntryInput, layout: Layout) {
    const c = dexEntryPalette(input.color ?? "black");
    const qr = encodeQr(input.qrUrl, "M");
    const quiet = 2;
    const qrModules = qr.length + quiet * 2;
    const qrInner = QR_PATCH - 56;
    const lessonName = (input.lessonName ?? "").trim();
    const textX = PAD + QR_PATCH + 70;
    const textW = FRONT_W - PAD - textX;

    return (
        <div style={{width: FRONT_W, height: FRONT_H, display: "flex", position: "relative", fontFamily: "Barlow"}}>
            {/* Card frame */}
            <div
                style={abs({
                    left: FRAME_STROKE / 2,
                    top: FRAME_STROKE / 2,
                    width: FRONT_W - FRAME_STROKE,
                    height: FRONT_H - FRAME_STROKE,
                    border: `${FRAME_STROKE}px solid ${c.frame}`,
                    borderRadius: FRAME_RADIUS
                })}
            />
            {/* Header */}
            <div style={abs({left: PAD, top: layout.y.header, fontSize: 104, fontWeight: 600, letterSpacing: "0.18em", color: c.label, lineHeight: 1})}>
                DEX ENTRY
            </div>
            {input.dexNumber ? (
                <div style={abs({right: PAD, top: layout.y.header, fontSize: 104, fontWeight: 700, color: c.number, lineHeight: 1})}>
                    {`#${input.dexNumber}`}
                </div>
            ) : null}
            {/* Photo credit, right under the panel */}
            {input.username ? (
                <div style={abs({right: PAD, top: layout.y.credit, fontSize: 72, fontWeight: 500, color: c.credit, lineHeight: 1})}>
                    {`Photo by @${input.username}`}
                </div>
            ) : null}
            {/* Species name */}
            <div
                style={abs({
                    left: PAD,
                    top: layout.y.name,
                    width: INNER_W,
                    flexDirection: "column",
                    fontFamily: "BarlowSC",
                    fontStyle: "italic",
                    fontWeight: 800,
                    fontSize: layout.nameSize,
                    lineHeight: 1,
                    color: c.name
                })}
            >
                {layout.nameLines.map((line) => (
                    <div key={line} style={{display: "flex"}}>
                        {line}
                    </div>
                ))}
            </div>
            <div style={abs({left: PAD, top: layout.y.rule1, width: INNER_W, height: RULE, backgroundColor: c.rule, borderRadius: RULE})} />
            {/* Lesson row */}
            <div style={abs({left: PAD, top: layout.y.lessonRow, width: INNER_W, height: 140, alignItems: "center", justifyContent: "space-between"})}>
                <div style={{display: "flex", fontSize: 92, fontWeight: 600, letterSpacing: "0.18em", color: c.lessonLabel}}>LESSON</div>
                {lessonName ? (
                    <div style={{display: "flex", fontFamily: "BarlowSC", fontStyle: "italic", fontWeight: 700, fontSize: layout.lessonNameSize, color: c.lessonName}}>
                        {lessonName}
                    </div>
                ) : null}
            </div>
            {layout.quoteLines.length ? (
                <div
                    style={abs({
                        left: PAD,
                        top: layout.y.quote,
                        width: INNER_W,
                        flexDirection: "column",
                        fontFamily: "BarlowSC",
                        fontStyle: "italic",
                        fontWeight: 800,
                        fontSize: layout.quoteSize,
                        lineHeight: 1.08,
                        color: c.quote
                    })}
                >
                    {layout.quoteLines.map((line) => (
                        <div key={line} style={{display: "flex"}}>
                            {line}
                        </div>
                    ))}
                </div>
            ) : null}
            <div style={abs({left: PAD, top: layout.y.rule2, width: INNER_W, height: RULE, backgroundColor: c.rule, borderRadius: RULE})} />
            {/* QR patch */}
            <div
                style={abs({
                    left: PAD,
                    top: layout.y.bottom,
                    width: QR_PATCH,
                    height: QR_PATCH,
                    backgroundColor: c.qrPatch,
                    borderRadius: 64,
                    alignItems: "center",
                    justifyContent: "center"
                })}
            >
                <svg width={qrInner} height={qrInner} viewBox={`0 0 ${qrModules} ${qrModules}`} shapeRendering="crispEdges">
                    <path d={qrPath(qr, quiet)} fill={c.qrInk} />
                </svg>
            </div>
            {/* App line */}
            <div style={abs({left: textX, top: layout.y.bottom + 6, width: textW, flexDirection: "column", color: c.appLine})}>
                <div style={{display: "flex", fontSize: 98, fontWeight: 500, lineHeight: 1.12}}>Meet it in the Ark,</div>
                <div style={{display: "flex", fontSize: 98, fontWeight: 500, lineHeight: 1.12}}>a 3D world</div>
                <div
                    style={{
                        display: "flex",
                        marginTop: 34,
                        fontFamily: "BarlowSC",
                        fontStyle: "italic",
                        fontWeight: 800,
                        fontSize: 178,
                        lineHeight: 1,
                        color: c.url
                    }}
                >
                    animaldex.app
                </div>
                <div style={{display: "flex", marginTop: 44}}>
                    {["iOS", "Android"].map((label) => (
                        <div
                            key={label}
                            style={{
                                display: "flex",
                                marginRight: 34,
                                padding: "10px 56px 16px",
                                border: `8px solid ${c.pill}`,
                                borderRadius: 120,
                                fontSize: 84,
                                fontWeight: 600,
                                lineHeight: 1.1,
                                color: c.pill
                            }}
                        >
                            {label}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}

async function photoPanel(photo: Buffer, w: number, h: number, focus?: {x: number; y: number} | null): Promise<{png: Buffer; stats: DexEntryPhotoStats}> {
    // Bake EXIF orientation first so sizes and the focus point are in display space.
    const upright = await sharp(photo, {failOn: "none"}).rotate().toBuffer({resolveWithObject: true});
    const sourceWidth = upright.info.width;
    const sourceHeight = upright.info.height;
    const scale = Math.max(w / sourceWidth, h / sourceHeight);
    const cropW = Math.min(sourceWidth, Math.round(w / scale));
    const cropH = Math.min(sourceHeight, Math.round(h / scale));
    const fx = Math.min(1, Math.max(0, focus?.x ?? 0.5));
    const fy = Math.min(1, Math.max(0, focus?.y ?? 0.5));
    const left = Math.round(Math.min(sourceWidth - cropW, Math.max(0, fx * sourceWidth - cropW / 2)));
    const top = Math.round(Math.min(sourceHeight - cropH, Math.max(0, fy * sourceHeight - cropH / 2)));
    const stats: DexEntryPhotoStats = {
        sourceWidth,
        sourceHeight,
        cropLongEdge: Math.max(cropW, cropH),
        effectiveDpi: Math.round(cropW / (w / DEX_ENTRY_DPI))
    };
    let pipeline = sharp(upright.data).extract({left, top, width: cropW, height: cropH}).resize(w, h, {fit: "fill", kernel: "lanczos3"});
    if (scale > 1.2) pipeline = pipeline.sharpen({sigma: 1.1, m1: 0.6, m2: 1.6});
    const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="${PHOTO_RADIUS}" ry="${PHOTO_RADIUS}" fill="#fff"/></svg>`);
    const png = await pipeline
        .removeAlpha()
        .ensureAlpha()
        .composite([{input: mask, blend: "dest-in"}])
        .png()
        .toBuffer();
    return {png, stats};
}

export async function renderDexEntryFront(input: DexEntryInput, opts: {fontsDir?: string} = {}): Promise<DexEntryFront> {
    const fonts = await loadMerchFonts(opts.fontsDir);
    const layout = computeLayout(fonts, input);
    const svg = await satori(frontElement(input, layout), {width: FRONT_W, height: FRONT_H, fonts: fonts.satori});
    const panel = await photoPanel(input.photo, layout.photo.w, layout.photo.h, input.focus);
    const png = await sharp(Buffer.from(svg), {density: 72})
        .composite([{input: panel.png, left: layout.photo.x, top: layout.photo.y}])
        .png({compressionLevel: 9})
        .withMetadata({density: DEX_ENTRY_DPI})
        .toBuffer();
    return {png, width: FRONT_W, height: FRONT_H, photo: panel.stats};
}

/** Back nape print: brand primary lockup (for dark backgrounds) with the motto under it. */
export async function renderDexEntryBack(opts: {fontsDir?: string; brandSvgPath?: string; color?: TeeColor} = {}): Promise<{png: Buffer; width: number; height: number}> {
    const fonts = await loadMerchFonts(opts.fontsDir);
    const color = opts.color ?? "black";
    const brandSvg = await readFile(opts.brandSvgPath ?? path.join(MERCH_DIR, color === "white" ? "assets/brand-primary-light-bg.svg" : "assets/brand-primary-dark-bg.svg"));
    const logoW = BACK_W;
    const logo = await sharp(brandSvg, {density: 600}).resize({width: logoW}).png().toBuffer();
    // The lockup has padding around the mark; trim it so the motto sits close.
    const trimmed = await sharp(logo).trim({threshold: 1}).png().toBuffer({resolveWithObject: true});
    const logoH = trimmed.info.height;
    const logoTrimW = trimmed.info.width;
    const motto = "Every animal has a lesson.";
    const mottoSize = fitSize(fonts.metrics.condBoldItalic, motto, logoTrimW * 0.9, 150, 60) ?? 100;
    const gap = Math.round(mottoSize * 0.45);
    const height = logoH + gap + Math.round(mottoSize * 1.15);
    const svg = await satori(
        <div style={{width: BACK_W, height, display: "flex", position: "relative"}}>
            <div
                style={abs({
                    left: 0,
                    top: logoH + gap,
                    width: BACK_W,
                    justifyContent: "center",
                    fontFamily: "BarlowSC",
                    fontStyle: "italic",
                    fontWeight: 700,
                    fontSize: mottoSize,
                    lineHeight: 1,
                    color: dexEntryPalette(color).motto
                })}
            >
                {motto}
            </div>
        </div>,
        {width: BACK_W, height, fonts: fonts.satori}
    );
    const png = await sharp(Buffer.from(svg), {density: 72})
        .composite([{input: trimmed.data, left: Math.round((BACK_W - logoTrimW) / 2), top: 0}])
        .png({compressionLevel: 9})
        .withMetadata({density: DEX_ENTRY_DPI})
        .toBuffer();
    return {png, width: BACK_W, height};
}

/**
 * Flat shop mockup: the front print placed on a black tee, square, on a light studio ground.
 * `size` is the output edge in px. The tee base comes from the owner's design-04 mockup with the old card painted out.
 */
export async function renderDexEntryMockup(frontPng: Buffer, opts: {size?: number; teePath?: string; color?: TeeColor} = {}): Promise<Buffer> {
    const size = opts.size ?? 1600;
    const tee = await readFile(opts.teePath ?? path.join(MERCH_DIR, `assets/tee-front-${opts.color ?? "black"}.png`));
    // Base art is 1040 x 1140; torso spans x 236..804, collar bottom ~y 100.
    const baseW = 1040;
    const baseH = 1140;
    const k = size / baseH;
    const teeW = Math.round(baseW * k);
    const teeImg = await sharp(tee).resize(teeW, size, {kernel: "lanczos3"}).png().toBuffer();
    const cardW = Math.round(352 * k);
    const cardH = Math.round((cardW * FRONT_H) / FRONT_W);
    const card = await sharp(frontPng).resize(cardW, cardH, {kernel: "lanczos3"}).png().toBuffer();
    const cardLeft = Math.round((520 - 176) * k);
    const cardTop = Math.round(196 * k);
    const canvas = sharp({create: {width: size, height: size, channels: 4, background: "#E8E9E4"}});
    return canvas
        .composite([
            {input: teeImg, left: Math.round((size - teeW) / 2), top: 0},
            {input: card, left: Math.round((size - teeW) / 2) + cardLeft, top: cardTop}
        ])
        .png({compressionLevel: 9})
        .toBuffer();
}

/** Front + back pair, like the designer's mockup sheet (for review and the product page gallery). */
export async function renderDexEntryPairMockup(frontPng: Buffer, backPng: Buffer, opts: {height?: number; backTeePath?: string; color?: TeeColor} = {}): Promise<Buffer> {
    const height = opts.height ?? 1400;
    const front = await renderDexEntryMockup(frontPng, {size: height, color: opts.color});
    const backTee = await readFile(opts.backTeePath ?? path.join(MERCH_DIR, `assets/tee-back-${opts.color ?? "black"}.png`));
    const k = height / 1140;
    const teeW = Math.round(1040 * k);
    const backTeeImg = await sharp(backTee).resize(teeW, height, {kernel: "lanczos3"}).png().toBuffer();
    const napeW = Math.round(150 * k);
    const nape = await sharp(backPng).resize({width: napeW, kernel: "lanczos3"}).png().toBuffer();
    const backSide = await sharp({create: {width: height, height, channels: 4, background: "#E8E9E4"}})
        .composite([
            {input: backTeeImg, left: Math.round((height - teeW) / 2), top: 0},
            {input: nape, left: Math.round((height - teeW) / 2 + (520 * k - napeW / 2)), top: Math.round(128 * k)}
        ])
        .png()
        .toBuffer();
    return sharp({create: {width: height * 2, height, channels: 4, background: "#E8E9E4"}})
        .composite([
            {input: front, left: 0, top: 0},
            {input: backSide, left: height, top: 0}
        ])
        .png({compressionLevel: 9})
        .toBuffer();
}
