"use client";

import {useState} from "react";
import {ThumbsDownIcon, ThumbsUpIcon} from "@/app/[locale]/_components/icons";

type FeedbackStats = {
    helpfulCount: number;
    unhelpfulCount: number;
    helpfulnessPercent: number | null;
};

type SupportArticleFeedbackProps = {
    articleId: string;
    yesLabel: string;
    noLabel: string;
    prompt: string;
    thanksYes: string;
    thanksNo: string;
    stillStuckLabel: string;
    escalationDescription: string;
    talkToSupportLabel: string;
    talkToSupportHref: string;
    statsSummaryTemplate: string;
    statsFirstLabel: string;
    initialStats: FeedbackStats;
};

function formatStatsSummary(template: string, helpful: number, total: number) {
    return template.replace("{helpful}", helpful.toLocaleString()).replace("{total}", total.toLocaleString());
}

export default function SupportArticleFeedback({
    articleId,
    yesLabel,
    noLabel,
    prompt,
    thanksYes,
    thanksNo,
    stillStuckLabel,
    escalationDescription,
    talkToSupportLabel,
    talkToSupportHref,
    statsSummaryTemplate,
    statsFirstLabel,
    initialStats
}: SupportArticleFeedbackProps) {
    const [state, setState] = useState<"idle" | "yes" | "no" | "submitting">("idle");
    const [stats, setStats] = useState(initialStats);
    const totalVotes = stats.helpfulCount + stats.unhelpfulCount;

    async function submit(helpful: boolean) {
        if (state !== "idle") return;
        setState("submitting");

        try {
            const response = await fetch("/api/support/feedback", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({articleId, helpful, source: "article-page"})
            });

            const payload = await response.json() as {
                ok?: boolean;
                stats?: FeedbackStats;
            };

            if (!response.ok || !payload.ok) throw new Error("Feedback failed");

            if (payload.stats) {
                setStats(payload.stats);
            }

            setState(helpful ? "yes" : "no");
        } catch {
            setState("idle");
        }
    }

    return (
        <section aria-labelledby="article-feedback-title" className="max-w-3xl">
            <h2 id="article-feedback-title" className="part-title-sm">{prompt}</h2>
            <p className="mt-1 text-base leading-6 text-ink-300">
                {totalVotes > 0 ? formatStatsSummary(statsSummaryTemplate, stats.helpfulCount, totalVotes) : statsFirstLabel}
                {totalVotes > 0 && stats.helpfulnessPercent !== null ? ` (${stats.helpfulnessPercent}%)` : null}
            </p>
            {state === "idle" || state === "submitting" ? (
                <div className="mt-4 flex flex-wrap gap-3">
                    <button type="button" disabled={state === "submitting"} onClick={() => void submit(true)} className="btn btn-second">
                        <ThumbsUpIcon size={18} className="shrink-0" />
                        {yesLabel}
                    </button>
                    <button type="button" disabled={state === "submitting"} onClick={() => void submit(false)} className="btn btn-second">
                        <ThumbsDownIcon size={18} className="shrink-0" />
                        {noLabel}
                    </button>
                </div>
            ) : (
                <p role="status" className="box mt-4 text-ink-100">{state === "yes" ? thanksYes : thanksNo}</p>
            )}

            <h3 className="part-title-sm mt-10">{stillStuckLabel}</h3>
            <p className="mt-1 max-w-[44rem] text-base leading-7 text-ink-300">{escalationDescription}</p>
            <a href={talkToSupportHref} className={`btn mt-4 ${state === "no" ? "btn-main" : "btn-second"}`}>{talkToSupportLabel}</a>
        </section>
    );
}
