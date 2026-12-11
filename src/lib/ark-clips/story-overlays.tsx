import React from "react";
import satori from "satori";
import sharp from "sharp";
import {INK, LIME, SHADOW, loadFonts} from "@/lib/ark-clips/overlays";
import {CLIP_HEIGHT, CLIP_WIDTH} from "@/lib/ark-clips/shots";
import type {ArkStoryScript} from "@/lib/ark-clips/story";

/**
 * A mini story's words on the social version (C34-MINISTORY): big, clean subtitles in the upper third (under the
 * AnimalDex mark, clear of the bottom fifth the apps' captions cover), and the lesson card. The house look: Barlow
 * Condensed, white with a dark shadow, AnimalDex lime for the labels. The Discover version carries none of this.
 */

/** Where a subtitle block starts (px from the top): under the mark at 110 px. */
export const STORY_SUBTITLE_TOP = 270;

function Subtitle({text}: {text: string}) {
    const size = text.length > 44 ? 80 : 88;
    return (
        <div style={{position: "absolute", top: STORY_SUBTITLE_TOP, left: 70, right: 70, display: "flex", justifyContent: "center"}}>
            <div style={{display: "flex", textAlign: "center", justifyContent: "center", fontFamily: "Barlow", fontWeight: 800, fontSize: size, lineHeight: 1.06, color: "#ffffff", textShadow: SHADOW, letterSpacing: 0.2}}>{text}</div>
        </div>
    );
}

function LessonCard({script}: {script: ArkStoryScript}) {
    const power = script.power;
    const line = power?.line ?? "";
    return (
        <div style={{position: "absolute", top: 0, left: 0, width: CLIP_WIDTH, height: CLIP_HEIGHT, display: "flex", flexDirection: "column", alignItems: "center", background: "rgba(8,10,8,0.72)"}}>
            {power ? (
                <div style={{display: "flex", flexDirection: "column", alignItems: "center", marginTop: 520, width: CLIP_WIDTH, paddingLeft: 90, paddingRight: 90}}>
                    <div style={{display: "flex", background: LIME, color: INK, fontFamily: "Barlow", fontWeight: 800, fontSize: 46, padding: "6px 22px", letterSpacing: 3}}>ITS LESSON</div>
                    <div style={{display: "flex", textAlign: "center", justifyContent: "center", marginTop: 30, fontFamily: "Barlow", fontWeight: 800, fontSize: power.name.length > 22 ? 104 : 124, lineHeight: 1.0, color: "#ffffff", textShadow: SHADOW}}>{power.name}</div>
                    <div style={{display: "flex", textAlign: "center", justifyContent: "center", marginTop: 40, fontFamily: "Barlow", fontWeight: 600, fontSize: line.length > 70 ? 62 : 70, lineHeight: 1.12, color: "#ffffff", textShadow: SHADOW}}>{line}</div>
                </div>
            ) : null}
            <div style={{position: "absolute", top: 1330, left: 80, right: 80, display: "flex", flexDirection: "column", alignItems: "center"}}>
                <div style={{display: "flex", textAlign: "center", justifyContent: "center", fontFamily: "Barlow", fontWeight: 800, fontSize: 58, color: "#ffffff", textShadow: SHADOW}}>{script.cta.talk}</div>
                <div style={{display: "flex", marginTop: 18, background: LIME, color: INK, fontFamily: "Barlow", fontWeight: 800, fontSize: 56, padding: "6px 26px"}}>{script.cta.url}</div>
                <div style={{display: "flex", marginTop: 26, fontFamily: "Barlow", fontWeight: 600, fontSize: 44, color: "rgba(255,255,255,0.88)", textShadow: SHADOW}}>{script.cta.real}</div>
            </div>
        </div>
    );
}

async function toPng(element: React.ReactElement): Promise<Buffer> {
    const svg = await satori(<div style={{width: CLIP_WIDTH, height: CLIP_HEIGHT, display: "flex", position: "relative"}}>{element}</div>, {width: CLIP_WIDTH, height: CLIP_HEIGHT, fonts: await loadFonts()});
    return sharp(Buffer.from(svg)).png().toBuffer();
}

export const renderStorySubtitle = (text: string) => toPng(<Subtitle text={text} />);
export const renderStoryCard = (script: ArkStoryScript) => toPng(<LessonCard script={script} />);
