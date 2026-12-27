import type {CSSProperties} from "react";
import localFont from "next/font/local";

/**
 * Self-hosted so production builds do not download webfonts over the network.
 * Every page fetches this file ahead of its first text, so it holds only what
 * the site sets: every character of the Latin file, weights 500 to 700
 * (lighter text shows as 500, heavier as 700), and tabular numbers. Made from
 * Inter's Latin variable file with
 *   fonttools varLib.instancer <file> wght=500:700 -o inter-500-700.ttf
 *   pyftsubset inter-500-700.ttf --unicodes='*' --flavor=woff2
 *     --layout-features=calt,ccmp,kern,locl,mark,mkmk,tnum
 */
export const inter = localFont({
    src: [
        {
            path: "./font-files/inter-latin-wght-normal.woff2",
            weight: "500 700",
            style: "normal"
        }
    ],
    variable: "--font-inter",
    display: "swap"
});

/**
 * Only the faces the site actually sets, never preloaded: next/font preloads
 * every face of a family or none, and four of them (84 KB) competed on every
 * page with what the visitor came for. A page fetches the ones it sets.
 * - 500 normal: `font-display` elements with no weight class inherit the body's
 *   `font-medium`.
 * - 600 normal: the home hero "WILD" word (`font-semibold`).
 * - 700 normal: the default heading weight (`font-bold`, editorial-prose).
 * - 800 normal: `font-extrabold` and `font-black` headings (900 resolves to 800).
 * There is no 400 face or italic here; an italic display mark renders as a
 * synthesized oblique.
 *
 * Until a face arrives, a heading stands in a font already on the visitor's
 * device, with this font's measures, so nothing moves when it does: the
 * "Heading stand-in" faces in globals.css (Latin), then "Heading other scripts"
 * (every other script, the fallback next/font made for this family before).
 */
export const barlowCondensed = localFont({
    src: [
        {path: "./font-files/barlow-condensed-latin-500-normal.woff2", weight: "500", style: "normal"},
        {path: "./font-files/barlow-condensed-latin-600-normal.woff2", weight: "600", style: "normal"},
        {path: "./font-files/barlow-condensed-latin-700-normal.woff2", weight: "700", style: "normal"},
        {path: "./font-files/barlow-condensed-latin-800-normal.woff2", weight: "800", style: "normal"}
    ],
    variable: "--font-barlow-condensed",
    display: "swap",
    preload: false,
    adjustFontFallback: false,
    fallback: ["Heading stand-in Arial", "Heading stand-in Roboto", "Heading stand-in Roboto Regular", "Heading other scripts"]
});

/**
 * The word "AnimalDex" in the logo (`.brand-word`), on every page's first
 * screen: the heading font's 800 face with those letters only, so it can be
 * fetched ahead. Made with
 *   pyftsubset barlow-condensed-latin-800-normal.woff2 --text=AnimalDex
 *     --layout-features=kern,mark,liga --flavor=woff2
 *     --output-file=barlow-condensed-wordmark-800-normal.woff2
 */
export const wordmark = localFont({
    src: [{path: "./font-files/barlow-condensed-wordmark-800-normal.woff2", weight: "800", style: "normal"}],
    variable: "--font-wordmark",
    display: "swap",
    adjustFontFallback: false
});

/**
 * The display face's italic, the second voice (decision 245, S1's audit: the
 * old home page's italic line). One face, 600, never preloaded: only the home
 * hero's second line sets it, and next/font's size-adjusted fallback keeps
 * that line from shifting when it arrives. `font-display-italic` in Tailwind.
 */
export const barlowCondensedItalic = localFont({
    src: [{path: "./font-files/barlow-condensed-latin-600-italic.woff2", weight: "600", style: "italic"}],
    variable: "--font-barlow-condensed-italic",
    display: "swap",
    preload: false
});

/**
 * The chat's diagram panel (docs/rich-chat/SPEC.md, section 1.4): JetBrains
 * Mono (OFL, licence beside it), because a text diagram only lines up when
 * the box-drawing characters and arrows have the letters' advance, and
 * Android's monospace (Droid Sans Mono) has none of them. Never preloaded:
 * the browser fetches it only once a panel is drawn (the chat measures its
 * columns from the font's fixed 0.6 em advance, never by drawing it). No
 * size-adjusted Arial fallback either, which would misalign the diagram while
 * it loads. A 16 KB woff2 subset of the 267 KB TTF beside it (WEB-16): Latin,
 * punctuation, arrows, maths, box drawing, blocks and shapes, unhinted, no
 * layout features (a diagram wants no ligatures).
 */
export const diagramMono = localFont({
    src: [{path: "./font-files/jetbrains-mono-diagram-400-normal.woff2", weight: "400", style: "normal"}],
    variable: "--font-diagram-mono",
    display: "swap",
    preload: false,
    adjustFontFallback: false,
    fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"]
});

export const fontClassName = `${inter.variable} ${barlowCondensed.variable} ${wordmark.variable} ${barlowCondensedItalic.variable} ${diagramMono.variable}`;

export const fontCssVariables = {
    "--font-sans": "var(--font-inter)",
    "--font-display": "var(--font-barlow-condensed)"
} as CSSProperties;
