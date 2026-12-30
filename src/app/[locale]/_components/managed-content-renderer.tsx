import Image from "next/image";
import {notFound} from "next/navigation";
import Header from "@/app/[locale]/(composited)/_components/header";
import Footer from "@/app/[locale]/(composited)/_components/footer";
import {getManagedPage} from "@/lib/admin-content";
import {canRenderCodeBlock, getRenderedCodeDocument} from "@/lib/rendered-code-block";
import RenderedCodeFrame from "@/app/_components/rendered-code-frame";
import type {ContentImage} from "@/data/content-schema";
import {getScopedTranslator} from "@/loaders/translation";

type ManagedContentRendererProps = {
    locale: string;
    page: NonNullable<Awaited<ReturnType<typeof getManagedPage>>>;
};

function Picture({image, priority = false}: {image: ContentImage; priority?: boolean}) {
    return (
        <figure>
            <Image src={image.src} alt={image.alt} width={image.width} height={image.height} priority={priority} sizes="(min-width: 768px) 44rem, 100vw" className="h-auto w-full rounded-control" />
            {image.caption ? <figcaption className="label-sm mt-2">{image.caption}</figcaption> : null}
        </figure>
    );
}

export default async function ManagedContentRenderer({locale, page}: ManagedContentRendererProps) {
    if (!page) notFound();
    const sourceMigrated = typeof (page as typeof page & {cmsSourceMigrated?: unknown}).cmsSourceMigrated === "string";
    const t = await getScopedTranslator(locale, "nav");

    return (
        <>
            <Header locale={locale} t={t} />
            <main id="main" tabIndex={-1} className="min-h-screen w-full focus:outline-none">
                <article className="page flex flex-col gap-12 md:gap-16">
                    {page.headerHtml ? (
                        <RenderedCodeFrame
                            title="Page header"
                            documentHtml={getRenderedCodeDocument({language: "html+css+js", code: page.headerHtml})}
                            minHeight={240}
                        />
                    ) : (
                        <header>
                            <div className="page-head">
                                <h1>{page.title}</h1>
                                <p>{page.description}</p>
                            </div>
                            {page.tags.length ? (
                                <ul className="mt-4 flex flex-wrap gap-2">
                                    {page.tags.map((tag) => <li key={tag} className="chip">{tag}</li>)}
                                </ul>
                            ) : null}
                        </header>
                    )}
                    {sourceMigrated ? null : <div className="max-w-[44rem]"><Picture image={page.featuredImage} priority /></div>}
                    {page.sections.map((section, sectionIndex) => (
                        section.html !== undefined ? (
                            <RenderedCodeFrame
                                key={`${section.title}-${sectionIndex}`}
                                title={section.title || `Page section ${sectionIndex + 1}`}
                                documentHtml={getRenderedCodeDocument({language: "html+css+js", code: section.html})}
                                minHeight={sourceMigrated ? 280 : 320}
                            />
                        ) : (
                            <section key={`${section.title}-${sectionIndex}`} className="flex max-w-[44rem] flex-col gap-4">
                                <div>
                                    {section.kicker ? <p className="label mb-1">{section.kicker}</p> : null}
                                    <h2 className="part-title">{section.title}</h2>
                                </div>
                                {section.paragraphs.map((paragraph, index) => <p key={index} className="whitespace-pre-wrap text-[1.0625rem] leading-7 text-ink-200">{paragraph}</p>)}
                                {section.codeBlocks?.map((block, index) => block.render && canRenderCodeBlock(block.language) ? (
                                    <RenderedCodeFrame key={index} title={block.caption || `Embedded content ${index + 1}`} documentHtml={getRenderedCodeDocument(block)} minHeight={320} />
                                ) : (
                                    <figure key={index} className="theme-dark overflow-hidden rounded-control bg-[#080d0a]">
                                        <div className="label-sm border-b border-white/10 px-4 py-2">{block.language || "Text"}</div>
                                        <pre tabIndex={0} className="overflow-x-auto p-4 text-sm leading-6 text-primary-100"><code>{block.code}</code></pre>
                                        {block.caption ? <figcaption className="label-sm border-t border-white/10 px-4 py-3">{block.caption}</figcaption> : null}
                                    </figure>
                                ))}
                                {section.media?.type === "image" ? <Picture image={section.media.image} /> : null}
                            </section>
                        )
                    ))}
                </article>
            </main>
            <Footer t={t} />
        </>
    );
}
