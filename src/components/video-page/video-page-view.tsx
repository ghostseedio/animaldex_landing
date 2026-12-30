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
        <article className="page flex flex-col gap-5">
            {jsonLd ? <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(jsonLd).replace(/</g, "\\u003c")}} /> : null}
            {top}
            <div className="grid gap-6 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] md:gap-x-12">
                <div className="relative w-full max-w-[22rem] self-start overflow-hidden rounded-control bg-black">
                    <video src={videoUrl} poster={posterUrl ?? undefined} controls playsInline preload="metadata" className="block aspect-[9/16] max-h-[78vh] w-full bg-black object-contain md:max-h-none md:object-cover">
                        {title}
                    </video>
                    <ClipCaptions videoUrl={videoUrl} locale={locale} />
                </div>
                <div className="page-head">
                    {kindLabel ? <div className="label mb-2">{kindLabel}</div> : null}
                    <h1>{title}</h1>
                    {lines.map((line, index) => <p key={index}>{line}</p>)}
                    {powerLine ? <p className="!font-semibold !text-white">{powerLine}</p> : null}
                    {children ? <div className="mt-6 flex flex-wrap items-center gap-2">{children}</div> : null}
                </div>
            </div>
        </article>
    );
}
