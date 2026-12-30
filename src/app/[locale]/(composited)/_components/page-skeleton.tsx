/**
 * Loading skeleton for the static hubs and detail pages under (composited).
 *
 * Without one a client-side navigation to a hub or a detail page (home,
 * /animals, /blog, /qualities, /locations, a species page) shows nothing until
 * the whole RSC payload lands, which on a cold ISR render is several seconds
 * of a page that looks frozen. This paints the page's own shape at once
 * instead: its name, a sentence, a button and a grid of pictures. The white/NN
 * tokens flip to ink in the light theme on their own.
 * min-h-screen keeps the footer from jumping up while the page streams in.
 *
 * It is mounted per segment (each `loading.tsx` re-exports it), NOT at the
 * route-group level: a Suspense boundary above a `force-dynamic` page
 * (/u/[handle], /compare/[slug], /checkout, the CMS catch-all) would stream a
 * 200 before the page could throw notFound() or redirect(), turning real 404s
 * into soft 404s. Only segments whose pages are statically rendered get one.
 *
 * The same goes for a page that Next draws when somebody first asks for its address (/tier-list/page/<n>): below a
 * loading screen, one that does not exist answers 200. Those of such a segment live in (no-loading-screen).
 *
 * Every page of such a segment carries it, whether or not it is ever shown, so the bars' look is said once on the
 * elements around them: `i` is a strong bar, `b` a faint one.
 */
export default function PageSkeleton() {
    return (
        <div
            aria-busy="true"
            aria-hidden="true"
            className="page min-h-screen animate-pulse [&_b]:block [&_b]:rounded-tag [&_b]:bg-white/5 [&_i]:block [&_i]:rounded-tag [&_i]:bg-white/10"
        >
            <div className="page-head">
                <i className="h-10 w-9/12 md:h-14" />
                <b className="mt-4 h-4 w-11/12" />
                <b className="mt-2.5 h-4 w-7/12" />
                <i className="mt-6 h-[3.25rem] w-40 !rounded-control" />
            </div>

            <div className="mt-14 md:mt-20">
                <i className="h-7 w-56" />
                <div className="tiles mt-6 [&>div>i]:aspect-[4/3] [&>div>i]:!rounded-control [&_b]:mt-3 [&_b]:h-4 [&_b]:w-9/12">
                    {[0, 1, 2, 3, 4, 5, 6, 7].map((item) => (
                        <div key={item}>
                            <i />
                            <b />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
