export type HomeRobloxWords = {
    title: string;
    line: string;
    soon: string;
    play: string;
    shotAlt: string;
    markAlt: string;
};

/**
 * "AnimalDex Ark — coming soon to Roblox": one slim, edge-to-edge band (owner 2026-12-11). While the experience is
 * not public there is no button, only "Coming soon"; once `ROBLOX_EXPERIENCE_URL` is set (`lib/roblox-experience.ts`)
 * the same band says "Play on Roblox". Pictures: real in-game screenshots only (`public/images/home/roblox/shot-*`,
 * picked up as they appear); with none yet, the AnimalDex brand mark. The game trailer (`readRobloxTrailer`), when present,
 * plays muted on a loop in place of the screenshots (owner 2026-12-15).
 */
export default function HomeRobloxBand({words, url, shots, trailer = null}: {words: HomeRobloxWords; url: string | null; shots: string[]; trailer?: {src: string; poster: string} | null}) {
    return (
        <section aria-labelledby="home-roblox-title" className="mt-20 border-y border-line-200 bg-surface-900 md:mt-32">
            <div className="mx-auto grid w-full max-w-[88rem] items-center gap-x-8 gap-y-5 px-4 py-6 md:grid-cols-[auto_1fr_auto] md:px-8 md:py-7">
                {trailer ? (
                    <video
                        src={trailer.src}
                        poster={trailer.poster || undefined}
                        autoPlay
                        muted
                        loop
                        playsInline
                        preload="metadata"
                        aria-label={words.shotAlt}
                        width={960}
                        height={540}
                        className="theme-dark aspect-video w-full select-none bg-black object-cover md:w-[26rem]"
                    />
                ) : shots.length ? (
                    <div className="theme-dark flex gap-px md:w-[19rem]">
                        {shots.map((src) => (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img key={src} src={src} alt={words.shotAlt} width={320} height={180} loading="lazy" decoding="async" draggable={false} className="aspect-video min-w-0 flex-1 select-none object-cover" />
                        ))}
                    </div>
                ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src="/images/brand/tile-v2-192.webp" alt={words.markAlt} width={64} height={64} loading="lazy" decoding="async" className="h-[64px] w-[64px] rounded-control" />
                )}
                <div className="min-w-0">
                    <h2 id="home-roblox-title" className="font-display text-2xl font-bold leading-tight tracking-tight text-white [text-wrap:balance] md:text-3xl">{words.title}</h2>
                    <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-ink-200 md:text-base">{words.line}</p>
                </div>
                {url ? (
                    <a href={url} rel="noopener" className="btn btn-main btn-sm md:justify-self-end">
                        {words.play}
                        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M9 7h8v8" /></svg>
                    </a>
                ) : (
                    <p className="chip justify-self-start md:justify-self-end">{words.soon}</p>
                )}
            </div>
        </section>
    );
}
