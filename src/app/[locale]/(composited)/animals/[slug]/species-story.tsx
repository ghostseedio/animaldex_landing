"use client";

import {useEffect, useState} from "react";
import {useCloudNarration} from "@/components/narration/use-cloud-narration";

type SpeciesStoryProps = {
    text: string;
    locale: string;
    /** The look of the text. */
    className?: string;
    labels: {listen: string; stop: string; loading: string};
};

/**
 * A few sentences about the animal and a button that reads them aloud: in the browser's own voice, or, for someone who
 * is signed in, in the saved AI voice (use-cloud-narration).
 */
export default function SpeciesStory({text, locale, className, labels}: SpeciesStoryProps) {
    const [speaking, setSpeaking] = useState(false);
    const [canSpeak, setCanSpeak] = useState(true);
    const cloud = useCloudNarration({text, locale});
    const cloudBusy = cloud.state !== "idle";
    const reading = speaking || cloud.state === "playing" || cloud.state === "paused";

    useEffect(() => {
        setCanSpeak("speechSynthesis" in window);
        return () => window.speechSynthesis?.cancel();
    }, []);

    const toggle = async () => {
        if (cloudBusy) {
            if (cloud.state === "ready") cloud.resume();
            else cloud.stop();
            return;
        }
        if (!speaking && cloud.signedIn && await cloud.start()) return;
        if (!("speechSynthesis" in window)) return;
        window.speechSynthesis.cancel();
        if (speaking) {
            setSpeaking(false);
            return;
        }
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = locale;
        utterance.onend = () => setSpeaking(false);
        utterance.onerror = () => setSpeaking(false);
        window.speechSynthesis.speak(utterance);
        setSpeaking(true);
    };

    return (
        <>
            <p className={className}>{text}</p>
            {canSpeak || cloud.signedIn ? (
                <button type="button" onClick={() => void toggle()} disabled={cloud.state === "loading"} className="btn btn-text btn-sm -ml-3.5 mt-1">
                    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        {reading ? <rect x="6" y="6" width="12" height="12" rx="2" /> : <><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" /><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" /></>}
                    </svg>
                    {cloud.state === "loading" ? labels.loading : reading ? labels.stop : labels.listen}
                </button>
            ) : null}
        </>
    );
}
