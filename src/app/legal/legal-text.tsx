/** Links and strong words, in the opening and in the text. */
const LINKS = "[&_a]:font-semibold [&_a]:text-primary-200 [&_a]:underline [&_a]:underline-offset-4 [&_strong]:font-semibold [&_strong]:text-white";

/** The words come from Markdown and carry no classes of their own, so the look is said once, on the whole text. */
const TEXT = [
    "max-w-[44rem] text-[1.0625rem] leading-7 text-ink-200 marker:text-ink-300",
    "[&>:first-child]:mt-0 [&_h2]:mt-12 [&_h2]:scroll-mt-24 [&_h3]:mt-8 [&_p]:mt-4",
    "[&_:is(ol,ul)]:mt-4 [&_:is(ol,ul)]:flex [&_:is(ol,ul)]:flex-col [&_:is(ol,ul)]:gap-2.5 [&_:is(ol,ul)]:pl-6 [&_li>p]:mt-0 [&_ol]:list-decimal [&_ul]:list-disc"
].join(" ");

/**
 * A legal text: its title, date and opening words, a list of links to its sections, and the text at reading width.
 * `html` is the document as `withHeadingIds` leaves it; not a word of it changes. English for every reader.
 */
export default function LegalText({html, contents = "On this page"}: {html: string; contents?: string}) {
    const cut = html.indexOf("<h2");
    const opening = cut < 0 ? html : html.slice(0, cut);
    const text = (cut < 0 ? "" : html.slice(cut)).replace(/<h2(?=[ >])/g, '<h2 class="part-title"').replace(/<h3(?=[ >])/g, '<h3 class="part-title-sm"');
    const sections = Array.from(html.matchAll(/<h2 id="([^"]+)">([\s\S]*?)<\/h2>/g), ([, id, title]) => ({id, title: title.replace(/<[^>]+>/g, "")}));

    return (
        <div className="page break-words">
            <header lang="en" className={`page-head ${LINKS}`} dangerouslySetInnerHTML={{__html: opening}} />
            <div className="mt-8 flex flex-col gap-10 lg:grid lg:grid-cols-[minmax(0,44rem)_minmax(0,20rem)] lg:gap-16">
                {sections.length > 1 ? (
                    <nav aria-labelledby="legal-contents" className="lg:sticky lg:top-24 lg:order-last lg:self-start">
                        <p id="legal-contents" className="label">{contents}</p>
                        <ul lang="en" className="mt-1.5 [&_a]:inline-block [&_a]:py-1.5 [&_a]:leading-6 [&_a]:text-ink-200 [&_a]:underline [&_a]:decoration-white/30 [&_a]:underline-offset-4 [&_a:hover]:text-white">
                            {sections.map((section) => <li key={section.id}><a href={`#${section.id}`} dangerouslySetInnerHTML={{__html: section.title}} /></li>)}
                        </ul>
                    </nav>
                ) : null}
                <div lang="en" className={`${TEXT} ${LINKS}`} dangerouslySetInnerHTML={{__html: text}} />
            </div>
        </div>
    );
}
