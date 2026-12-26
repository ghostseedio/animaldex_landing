"use client";

/**
 * An animal that waits in the zoo (`lib/zoo-wait.ts`): one bar that fills until its release and one line under it, "Released in 12 days".
 * In the chat it stands in place of the ideas and the message bar; on the card and in its sheet it stands where the place is said.
 *
 * "Release now · N Credits" is drawn only where the server names a price. It asks once more, and nothing is sent before the server's own
 * quote for the release (`/api/ark/release`) says the same price: what is charged is what was shown.
 */

import {useMemo, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {useOptionalAppCredits} from "@/app/[locale]/(authenticated)/app/_components/app-credits";
import {useArkLifeWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {askZooWait, noteZooWait, useZooWaitWords} from "@/components/ark/use-zoo-wait";
import type {ArkLifeWords} from "@/lib/ark-capture-lives";
import {arkReleaseKey, arkReleaseQuoteFromApi, arkReleaseResultFromApi, type ArkReleaseResult} from "@/lib/ark-release";
import {fillPluralWords} from "@/lib/plural-words";
import {zooWaitLine, zooWaitShare, type ZooWait, type ZooWaitWords} from "@/lib/zoo-wait";

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300";
const BUTTON = `inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-center text-[14px] font-bold leading-5 transition-colors motion-reduce:transition-none disabled:opacity-60 ${FOCUS}`;
const FILLED = `${BUTTON} bg-primary-400 text-canvas-950 hover:bg-primary-300`;
const PLAIN = `${BUTTON} border border-white/15 text-white hover:bg-white/[0.06]`;

/**
 * Sends the release only when the server's quote is the price that was shown. Its answer: released. `noCredits`: too few. `notNow`: it cannot go
 * now, or not at that price. `failed`: no answer.
 */
export async function releaseForPrice(animalId: string, price: number, clientKey: string): Promise<ArkReleaseResult | "noCredits" | "notNow" | "failed"> {
    try {
        const asked = await fetch(`/api/ark/release?animal=${encodeURIComponent(animalId)}`, {credentials: "same-origin", cache: "no-store"});
        if (!asked.ok) return "failed";
        const quote = arkReleaseQuoteFromApi((await asked.json() as {quote?: unknown} | null)?.quote);
        if (!quote) return "failed";
        if (!quote.eligible || quote.credits !== price) return "notNow";
        const response = await fetch("/api/ark/release", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({animalId, clientKey})});
        const body = await response.json().catch(() => null) as {ok?: boolean; release?: unknown; code?: string} | null;
        const release = body?.ok === true ? arkReleaseResultFromApi(body.release) : null;
        if (release) return release;
        return body?.code === "insufficient_credits" ? "noCredits" : body?.code && body.code !== "failed" ? "notNow" : "failed";
    } catch {
        return "failed";
    }
}

type Problem = Exclude<Awaited<ReturnType<typeof releaseForPrice>>, ArkReleaseResult>;

function ReleaseNow({wait, price, captureId, name, words, lifeWords, locale, onReleased}: {wait: ZooWait; price: number; captureId: string; name: string; words: ZooWaitWords; lifeWords: ArkLifeWords; locale: string; onReleased?: (release: ArkReleaseResult) => void}) {
    const credits = useOptionalAppCredits();
    const [asking, setAsking] = useState(false);
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<Problem | null>(null);
    // One key while it is open: a second tap, or a lost answer asked again, never charges twice.
    const key = useMemo(() => arkReleaseKey(), [wait.animal_id]); // eslint-disable-line react-hooks/exhaustive-deps
    if (!asking) {
        return <button type="button" onClick={() => { setProblem(null); setAsking(true); }} className={`mt-3 w-full ${FILLED}`} data-testid="zoo-wait-now">{fillPluralWords(words.now, {credits: price}, locale)}</button>;
    }
    const short = problem === "noCredits" || (wait.balance !== null && wait.balance < price);
    const release = () => {
        if (busy) return;
        setBusy(true);
        setProblem(null);
        void releaseForPrice(wait.animal_id, price, key).then((answer) => {
            setBusy(false);
            if (typeof answer === "string") {
                setProblem(answer);
                if (answer !== "noCredits") void askZooWait(captureId);
                return;
            }
            credits?.applyDelta(-price);
            noteZooWait(captureId, null);
            onReleased?.(answer);
        });
    };
    return (
        <div className="mt-3 border-t border-white/10 pt-3" role="group" aria-label={fillPluralWords(lifeWords.releaseTitle, {name})} data-testid="zoo-wait-confirm">
            <p className="text-[15px] font-bold leading-5 text-white">{fillPluralWords(lifeWords.releaseTitle, {name})}</p>
            <p className="mt-1 text-[13px] leading-5 text-white/70">{lifeWords.releaseBody}</p>
            {wait.balance !== null ? <p className="mt-1 text-[13px] font-semibold leading-5 text-white">{fillPluralWords(lifeWords.reviveBalance, {balance: wait.balance.toLocaleString(locale)})}</p> : null}
            {short || problem ? (
                <p role="alert" className="mt-1 text-[13px] leading-5 text-amber-200" data-testid="zoo-wait-problem">
                    {short ? fillPluralWords(lifeWords.releaseShort, {credits: price, name}, locale) : problem === "notNow" ? lifeWords.releaseNotNow : lifeWords.reviveFailed}
                </p>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
                {short
                    ? <Link href="/app/credits#credits" className={FILLED} data-testid="zoo-wait-get-credits">{lifeWords.getCredits}</Link>
                    : <button type="button" onClick={release} disabled={busy} className={FILLED} data-testid="zoo-wait-spend">{fillPluralWords(lifeWords.releaseConfirm, {credits: price}, locale)}</button>}
                <button type="button" onClick={() => setAsking(false)} disabled={busy} className={PLAIN} data-testid="zoo-wait-cancel">{lifeWords.reviveCancel}</button>
            </div>
        </div>
    );
}

export default function ZooWaitBar({wait, captureId, name, locale, words: given, lifeWords: givenLife, now = Date.now(), className = "", onReleased}: {
    wait: ZooWait;
    captureId: string;
    /** The animal's name, for the question before anything is spent. */
    name: string;
    locale: string;
    /** The chat's own words; else the app's. */
    words?: ZooWaitWords;
    /** With `words`, outside the app: the release's own words in the page's language. */
    lifeWords?: ArkLifeWords;
    now?: number;
    className?: string;
    /** It was released here: whoever shows its place reads it again. */
    onReleased?: (release: ArkReleaseResult) => void;
}) {
    const shell = useZooWaitWords();
    const shellLife = useArkLifeWords();
    const lifeWords = givenLife ?? shellLife;
    const words = given ?? shell;
    const share = zooWaitShare(wait, now);
    const line = zooWaitLine(wait, words, locale, now);
    return (
        <div className={className} data-testid="zoo-wait">
            {/* Tall enough for its 8 pt corners to be corners. */}
            <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} aria-valuetext={line} aria-label={line} className="flex h-5 w-full overflow-hidden rounded-lg bg-white/[0.14]">
                <span className="block h-full bg-primary-400" style={{width: `${(share * 100).toFixed(1)}%`}} />
            </div>
            <p className="mt-2 text-[15px] font-semibold leading-6 text-white" data-testid="zoo-wait-line">{line}</p>
            {wait.price !== null ? <ReleaseNow wait={wait} price={wait.price} captureId={captureId} name={name} words={words} lifeWords={lifeWords} locale={locale} onReleased={onReleased} /> : null}
        </div>
    );
}
