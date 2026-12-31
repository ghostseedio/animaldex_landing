"use client";

/**
 * A result as a picture to send on (1080 × 1350): the animal in the middle of everyone who went before it, how far it came, and the
 * season's name. Its kind only: never the name its person gave it, never whose it is.
 */

import {useState} from "react";
import {shareFile} from "@/ark-scene/share-image";
import {seasonDrawing, seasonFit, seasonPhoto} from "@/components/season/season-art";
import type {SeasonSay} from "@/components/season/season-parts";
import {BarButton} from "@/components/season/season-sheet";
import {AS_IN_THE_APPS, SEASON_SIGN_PATHS} from "@/components/season/season-signs";
import {trackEvent} from "@/lib/analytics";
import {isLast, isOut, seasonCircle, seasonPlace, withNumber, type Season, type SeasonAnimal, type SeasonSignName, type SeasonStory} from "@/lib/season";

export type SeasonResult = {
    animal: SeasonAnimal;
    entered: number;
    /** While it is still in: how many are. */
    left: number | null;
};

export const storyResult = ({animal, entered, left}: SeasonStory): SeasonResult => ({animal, entered, left});
export const winnerResult = ({winner, entered}: Season): SeasonResult | null => winner && {animal: winner.animal, entered, left: null};

const WIDTH = 360, HEIGHT = 450, SHARP = 3, SITE = "animaldex.app";
const RING = 138, INNER = 0.66, CROWN = 46, DRAWING = 158, PHOTO = 166;
/** Longer than this no picture waits for a font. */
const FONT_WAIT_MS = 2000;
const WHITE = "#fff", GREY = "#A8B0AA", GOLD = "#FFC83D", HEART = "#FF6B7A";

type Written = {text: string; font: string; colour: string};

export async function seasonPicture({animal, entered, left}: SeasonResult, {words, locale}: SeasonSay): Promise<Blob | null> {
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH * SHARP;
    canvas.height = HEIGHT * SHARP;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.scale(SHARP, SHARP);

    // The site's own two fonts, under the names the page gives them. They have to be here before anything is written, whatever the page has
    // used so far. Each is asked for by its own name alone: of the stand-ins after it one is missing on every device, and that ends the
    // wait for the whole list at once.
    const style = window.getComputedStyle(document.body);
    const family = (name: string) => style.getPropertyValue(name).trim() || "sans-serif";
    const display = (weight: number, size: number) => `${weight} ${size}px ${family("--font-display")}`;
    const place = display(800, 76), title = display(800, 44), of = display(700, 22), fact = display(600, 17), label = `600 13px ${family("--font-sans")}`;
    await Promise.race([
        Promise.all([place, of, fact, label].map((font) => document.fonts.load(font.split(",")[0], `#0 ${words.title} ${animal.kind}`).catch(() => []))),
        new Promise((resolve) => window.setTimeout(resolve, FONT_WAIT_MS))
    ]);
    const photo = await seasonPhoto(animal.photo), drawing = photo ? null : await seasonDrawing(animal.slug);

    const sign = (name: SeasonSignName, x: number, y: number, size: number, colour: string) => {
        context.save();
        context.translate(x + size / 2, y + size / 2);
        context.scale(size * AS_IN_THE_APPS / 24, size * AS_IN_THE_APPS / 24);
        context.translate(-12, -12);
        context.fillStyle = colour;
        context.fill(new Path2D(SEASON_SIGN_PATHS[name]));
        context.restore();
    };
    /** Side by side on one line in the middle, smaller where there is too little room. */
    const line = (y: number, ...parts: Written[]) => {
        const gap = 8;
        const widths = parts.map(({font, text}) => {
            context.font = font;
            return context.measureText(text).width;
        });
        const whole = widths.reduce((sum, width) => sum + width, gap * (parts.length - 1)), scale = Math.min(1, (WIDTH - 32) / whole);
        context.save();
        context.translate(WIDTH / 2, y);
        context.scale(scale, scale);
        let x = -whole / 2;
        parts.forEach(({text, font, colour}, index) => {
            context.font = font;
            context.fillStyle = colour;
            context.fillText(text, x, 0);
            x += widths[index] + gap;
        });
        context.restore();
    };

    context.fillStyle = "#07100B";
    context.fillRect(0, 0, WIDTH, HEIGHT);

    // Around the animal a light for each one that it has outlasted. The last one standing has all of them, and the crown.
    const wearsCrown = isLast(animal), reached = left ?? animal.place ?? 1;
    const middle = {x: WIDTH / 2, y: 12 + RING + 6};
    for (const isLit of [false, true]) {
        context.beginPath();
        for (let index = 1; index <= entered; index += 1) {
            if (index > reached !== isLit) continue;
            const dot = seasonCircle.dot(index, entered, RING);
            if (Math.hypot(dot.x, dot.y) < RING * INNER || (wearsCrown && Math.hypot(dot.x, dot.y + RING * 0.84) < CROWN * 0.72)) continue;
            context.moveTo(middle.x + dot.x + dot.radius, middle.y + dot.y);
            context.arc(middle.x + dot.x, middle.y + dot.y, dot.radius, 0, 2 * Math.PI);
        }
        context.fillStyle = isLit ? "rgba(255,255,255,0.82)" : "rgba(255,255,255,0.16)";
        context.fill();
    }
    context.imageSmoothingQuality = "high";
    if (photo) {
        const {naturalWidth: width, naturalHeight: height} = photo, part = Math.min(width, height);
        context.save();
        context.beginPath();
        context.arc(middle.x, middle.y, PHOTO / 2, 0, 2 * Math.PI);
        context.clip();
        context.drawImage(photo, (width - part) / 2, (height - part) / 2, part, part, middle.x - PHOTO / 2, middle.y - PHOTO / 2, PHOTO, PHOTO);
        context.restore();
    } else if (drawing) {
        const {image, edge} = drawing, fit = seasonFit(drawing, DRAWING, DRAWING * 0.86);
        const {naturalWidth: width, naturalHeight: height} = image;
        context.drawImage(image, edge.left * width, edge.top * height, edge.width * width, edge.height * height, middle.x - fit.width / 2, middle.y - fit.height / 2, fit.width, fit.height);
    }
    if (wearsCrown) sign("crown", middle.x - CROWN / 2, middle.y - RING * 0.84 - CROWN / 2, CROWN, GOLD);

    const facts = (...items: string[]): Written => ({text: items.join(" · "), font: fact, colour: GREY});
    if (wearsCrown) {
        line(357, {text: words.title, font: title, colour: WHITE});
        line(386, facts(animal.kind, withNumber(words.animals, entered, locale)));
    } else if (isOut(animal) && animal.place !== null) {
        // (Without the marks that keep "#" on the left of its number on a page.)
        line(367, {text: seasonPlace(animal.place, locale).replace(/[\u2066-\u2069]/g, ""), font: place, colour: WHITE}, {text: withNumber(words.of, entered, locale), font: of, colour: GREY});
        line(394, facts(animal.kind));
    } else {
        line(344, {text: words.stillIn, font: title, colour: WHITE});
        const has = Math.min(animal.hearts ?? 0, 5), shown = Math.max(has, 1);
        for (let index = 0; index < shown; index += 1) sign("heart", WIDTH / 2 - (shown * 24.4 - 4.4) / 2 + index * 24.4, 357, 20, index < has ? HEART : "rgba(255,255,255,0.12)");
        line(396, left === null ? facts(animal.kind) : facts(animal.kind, withNumber(words.left, left, locale)));
    }

    if (wearsCrown) {
        // (The season's name stands there large already.)
        line(430, {text: SITE, font: label, colour: GREY});
    } else {
        sign("crown", 16, 416, 18, GOLD);
        context.font = label;
        context.fillStyle = WHITE;
        context.fillText(words.title, 42, 430);
        context.fillStyle = GREY;
        context.fillText(SITE, WIDTH - 16 - context.measureText(SITE).width, 430);
    }
    return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

/** The phone's own share sheet with the picture in it; where there is none, the picture is saved. */
export default function SeasonShareButton({result, say}: {result: SeasonResult; say: SeasonSay}) {
    const [isDrawing, setIsDrawing] = useState(false);
    const share = async () => {
        if (isDrawing) return;
        setIsDrawing(true);
        try {
            const picture = await seasonPicture(result, say), {title} = say.words;
            if (!picture) return;
            trackEvent("season_share", {of: isLast(result.animal) ? "crown" : isOut(result.animal) ? "out" : "in"});
            await shareFile({file: new File([picture], `${title.replace(/[/\\]/g, " ")}.png`, {type: "image/png"}), title});
        } catch (error) {
            // (A drawing that may not be read cannot go into a picture.)
            console.warn("[season] no picture to share", error);
        } finally {
            setIsDrawing(false);
        }
    };
    return <BarButton icon="share" label={say.words.share} onTap={() => void share()} isBusy={isDrawing} testId="season-share" />;
}
