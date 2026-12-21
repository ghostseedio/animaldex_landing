import type {ReactNode} from "react";
import ClipCaptions from "@/components/ark-moments/clip-captions-lazy";

/**
 * One video of an animal as the main content of its page (3.4 P3c), on the public pages and the owner's page: the
 * vertical player first (poster, controls, no autoplay, never muted by script), then what it shows, with the page's
 * buttons (`children`) under the words. Server-rendered; the buttons are the only client parts. CLIP-CAPTIONS-UI: a voiced
 * Ark clip's captions are drawn over the player by a lazy client part (nothing for a clip with no caption files).
 */
export type VideoPageViewProps = {
    videoUrl: string;
    posterUrl: string | null;
    title: string;
    /** The small label over the title ("In the Ark"). */
    kindLabel: string | null;
    /** Paragraphs under the title. */
    lines: string[];
    /** "{power}: {line}". */
    powerLine: string | null;
    /** schema.org data of the video (public pages with a public clip). */
    jsonLd?: object | null;
    /** Something above the player and words (the owner's back link). */
    top?: ReactNode;
    /** The buttons and notes. */
    children?: ReactNode;
    /** The reader's language (the captions' toggle words); English without it. */
    locale?: string;
};

export default function VideoPageView({videoUrl, posterUrl, title, kindLabel, lines, powerLine, jsonLd, top, children, locale = "en"}: VideoPageViewProps) {
    return (
        <article className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-6 md:px-8 md:py-14">
            {jsonLd ? <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(jsonLd).replace(/</g, "\\u003c")}} /> : null}
            {top}
            <div className="grid gap-6 md:grid-cols-[minmax(0,22rem)_1fr] md:items-start md:gap-12">
                <div className="relative mx-auto w-full max-w-[22rem] overflow-hidden bg-black ring-1 ring-white/10">
                    <video src={videoUrl} poster={posterUrl ?? undefined} controls playsInline preload="metadata" className="block aspect-[9/16] max-h-[78vh] w-full bg-black object-contain md:max-h-none md:object-cover">
                        {title}
                    </video>
                    <ClipCaptions videoUrl={videoUrl} locale={locale} />
                </div>
                <div className="flex flex-col gap-4 border border-white/10 bg-white/[0.04] p-5 backdrop-blur-sm md:p-7">
                    {kindLabel ? <p className="text-xs font-black uppercase tracking-[.2em] text-primary-200">{kindLabel}</p> : null}
                    <h1 className="font-display text-3xl leading-tight text-white sm:text-4xl">{title}</h1>
                    {lines.map((line, index) => (
                        <p key={index} className={index === 0 ? "text-lg leading-8 text-ink-100" : "text-sm leading-6 text-ink-300"}>{line}</p>
                    ))}
                    {powerLine ? <p className="border-l-2 border-primary-400 pl-3 text-base font-bold leading-7 text-primary-100">{powerLine}</p> : null}
                    {children ? <div className="mt-1 flex flex-wrap items-center gap-3">{children}</div> : null}
                </div>
            </div>
        </article>
    );
}
