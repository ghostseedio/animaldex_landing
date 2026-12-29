/**
 * Loading skeleton for the static hubs and detail pages under (composited).
 *
 * Without one a client-side navigation to a hub or a detail page (home,
 * /animals, /blog, /qualities, /locations, a species page) shows nothing until
 * the whole RSC payload lands, which on a cold ISR render is several seconds
 * of a page that looks frozen. This paints a hero-shaped block and a
 * three-column card grid at once instead. Square edges, as everywhere on the
 * site; the white/NN tokens flip to ink in the light theme on their own.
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
            className="mx-auto min-h-screen w-full max-w-[92rem] animate-pulse px-4 pb-20 pt-10 md:px-8 md:pb-28 md:pt-14 [&_b]:block [&_b]:bg-white/5 [&_i]:block [&_i]:bg-white/10"
        >
            <div className="grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-12">
                <div className="max-w-[42rem]">
                    <i className="h-3 w-40" />
                    <i className="mt-4 h-11 md:h-14" />
                    <i className="mt-3 h-11 w-10/12 md:h-14" />
                    <b className="mt-5 h-4 w-11/12" />
                    <b className="mt-2 h-4 w-9/12" />
                    <b className="mt-2 h-4 w-7/12" />
                    <div className="mt-7 flex flex-wrap gap-3">
                        <i className="h-12 w-40" />
                        <b className="h-12 w-36 border border-white/10" />
                    </div>
                    <div className="mt-8 flex items-center gap-2 [&>i]:h-2 [&>i]:w-2 [&>i]:rounded-full">
                        <i />
                        <i />
                        <i />
                        <b className="ml-2 h-3 w-32" />
                    </div>
                </div>

                <div className="border border-white/10 bg-white/5 p-4 md:p-6">
                    <i className="aspect-[4/3]" />
                    <i className="mt-4 h-4 w-2/3" />
                    <b className="mt-2 h-3 w-1/2" />
                </div>
            </div>

            <div className="mt-14 border-t border-white/10 pt-10">
                <i className="h-8 w-64" />
                <b className="mt-3 h-4 w-96 max-w-full" />
                <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 [&>div]:border [&>div]:border-white/10 [&>div]:bg-white/5 [&>div>i]:aspect-[4/3] [&_p]:p-4 [&_p>i]:h-3 [&_p>i]:w-20 [&_p>i+i]:mt-3 [&_p>i+i]:h-5 [&_p>i+i]:w-3/4 [&_p>b]:mt-2 [&_p>b]:h-3 [&_p>b+b]:mt-1.5 [&_p>b+b]:w-5/6">
                    {[0, 1, 2, 3, 4, 5].map((item) => (
                        <div key={item}>
                            <i />
                            <p>
                                <i />
                                <i />
                                <b />
                                <b />
                            </p>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
