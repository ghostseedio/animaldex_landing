"use client";

/**
 * Plays one overheard conversation line by line (DESIGN §6.4): one clip each,
 * the next fetched while this one plays, the word being heard lit, a short
 * gap between speakers. Nothing is stitched.
 */

import {useCallback, useEffect, useRef, useState} from "react";
import {arkTalkNow} from "@/components/ark/ark-talk-store";
import {callSpokenIndex} from "@/lib/ask-animaldex/call-events";
import type {ArkDialogue} from "@/lib/ark-dialogue";

export type ArkDialoguePlayback = "idle" | "playing" | "paused" | "done";

export function useDialoguePlayer(dialogue: ArkDialogue | null) {
    const [status, setStatus] = useState<ArkDialoguePlayback>("idle");
    const [line, setLine] = useState(-1);
    const [word, setWord] = useState(-1);
    const clips = useRef(new Map<number, HTMLAudioElement>());
    const current = useRef(-1);
    const gap = useRef<number | null>(null);
    const frame = useRef<number | null>(null);

    const clip = useCallback((index: number) => {
        const url = dialogue?.lines[index]?.audioUrl;
        if (!url) return null;
        let audio = clips.current.get(index);
        // A clip that failed to load is asked for again, so "play" can retry it.
        if (!audio || audio.error) {
            audio = new Audio(url);
            audio.preload = "auto";
            clips.current.set(index, audio);
        }
        return audio;
    }, [dialogue]);

    const quiet = useCallback(() => {
        if (gap.current !== null) window.clearTimeout(gap.current);
        if (frame.current !== null) window.cancelAnimationFrame(frame.current);
        gap.current = null;
        frame.current = null;
        clips.current.forEach((audio) => {
            audio.onended = null;
            audio.onerror = null;
            audio.pause();
        });
    }, []);

    const follow = useCallback((index: number, audio: HTMLAudioElement) => {
        const words = dialogue?.lines[index]?.words ?? [];
        const tick = () => {
            setWord(callSpokenIndex(words, audio.currentTime));
            frame.current = window.requestAnimationFrame(tick);
        };
        tick();
    }, [dialogue]);

    const start = useCallback((index: number, fromStart: boolean) => {
        quiet();
        const audio = clip(index);
        if (!audio || !dialogue) {
            setStatus("done");
            return;
        }
        current.current = index;
        setLine(index);
        setStatus("playing");
        if (fromStart) {
            audio.currentTime = 0;
            setWord(-1);
        }
        audio.onended = () => {
            if (frame.current !== null) window.cancelAnimationFrame(frame.current);
            setWord(-1);
            if (index + 1 >= dialogue.lines.length) {
                setStatus("done");
                return;
            }
            gap.current = window.setTimeout(() => start(index + 1, true), dialogue.gapMs);
        };
        audio.onerror = () => setStatus("paused");
        clip(index + 1);
        // SCENE-VOICE: one speaker at a time: the scene's automatic conversation over the animals' heads gives way to this one.
        arkTalkNow().stage?.scene()?.yieldSpeech?.();
        audio.play().then(() => follow(index, audio)).catch(() => setStatus("paused"));
    }, [clip, dialogue, follow, quiet]);

    const play = useCallback(() => {
        if (status !== "paused" || current.current < 0) return start(0, true);
        // Paused in the gap between speakers: the line was heard, go on to the next.
        if (clips.current.get(current.current)?.ended) start(current.current + 1, true);
        else start(current.current, false);
    }, [start, status]);

    const pause = useCallback(() => {
        quiet();
        setStatus("paused");
    }, [quiet]);

    // Another conversation, or the player closing: stop and let the clips go.
    const id = dialogue?.id ?? null;
    useEffect(() => {
        const held = clips.current;
        setStatus("idle");
        setLine(-1);
        setWord(-1);
        current.current = -1;
        return () => {
            quiet();
            held.clear();
        };
    }, [id, quiet]);

    // SPEECH-BUBBLES (owner 2026-12-19): on the Ark's page, each line over its speaker's head as it is heard, the word lit.
    const shownLine = useRef<{key: string; speakerId: string; text: string; colour: number} | null>(null);
    useEffect(() => {
        const scene = arkTalkNow().stage?.scene();
        if (!scene?.speechLine || !dialogue) return;
        const before = shownLine.current;
        const at = status === "playing" ? dialogue.lines[line] : undefined;
        const speakerId = at ? at.animalId ?? dialogue.speakers.find((one) => one.speaker === at.speaker)?.animalId ?? null : null;
        if (before && (!at || before.speakerId !== speakerId)) {
            scene.speechLine({...before, final: true});
            shownLine.current = null;
        }
        if (!at || !speakerId) return;
        const order: string[] = [];
        for (const one of dialogue.lines) {
            const id = one.animalId ?? dialogue.speakers.find((speaker) => speaker.speaker === one.speaker)?.animalId ?? null;
            if (id && !order.includes(id)) order.push(id);
        }
        const text = at.words.length ? at.words.map((one) => one.text).join(" ") : at.text;
        const next = {key: dialogue.id || "gathering", speakerId, text, colour: Math.max(order.indexOf(speakerId), 0)};
        shownLine.current = next;
        scene.speechLine({...next, word: at.words.length ? word : undefined});
    }, [dialogue, status, line, word]);
    useEffect(() => () => {
        arkTalkNow().stage?.scene()?.endSpeechLines?.(id || "gathering");
    }, [id]);

    // DIALOGUE-VOICES (owner 2026-12-21: "keep the animal sounds"): the Ark's calls and ambience go on, lowered, under each spoken line.
    const playing = status === "playing";
    useEffect(() => {
        arkTalkNow().stage?.scene()?.setSoundUnderSpeech?.(playing);
        return () => arkTalkNow().stage?.scene()?.setSoundUnderSpeech?.(false);
    }, [playing]);

    return {status, line, word, play, pause};
}
