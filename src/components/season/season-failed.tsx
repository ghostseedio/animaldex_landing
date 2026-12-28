"use client";

import {useRouter} from "next/navigation";
import {SECOND_BUTTON, TYPE} from "@/components/season/season-parts";
import type {SeasonWords} from "@/lib/season-words";

type FailedWords = Pick<SeasonWords, "loadFailed" | "tryAgain">;

/** It could not be loaded: one line, and the way to try again. */
export default function SeasonFailed({words, onRetry}: {words: FailedWords; onRetry: () => void}) {
    return (
        <div className="mx-auto flex min-h-[240px] w-full max-w-[320px] flex-col items-center justify-center gap-4 px-4 py-12 text-center" role="alert" data-testid="season-failed">
            <p className={`text-white ${TYPE.title}`}>{words.loadFailed}</p>
            <button type="button" onClick={onRetry} className={SECOND_BUTTON}>{words.tryAgain}</button>
        </div>
    );
}

/** The server could not ask for it. It does not say what for: whether there is anything for this person is not known. */
export function SeasonNotReached({words}: {words: FailedWords}) {
    const router = useRouter();
    return <SeasonFailed words={words} onRetry={() => router.refresh()} />;
}
