import type {ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import {jsonLdHtml, type JsonLd} from "@/lib/seo/structured-data";

/**
 * The frame of the SEO lane's text pages (/ark/how-it-works, /ark/food-chain,
 * /about): a visible breadcrumb, one h1 with its intro, the page's sections
 * (h2 and below), and its JSON-LD. Server-rendered; no script.
 */

export type Crumb = {name: string; href: string};

export function Breadcrumbs({items, label}: {items: Crumb[]; label: string}) {
    return (
        <nav aria-label={label} className="text-sm text-ink-300">
            <ol className="flex flex-wrap items-center gap-x-2">
                {items.map((item, index) => (
                    <li key={item.href} className="flex items-center gap-2">
                        {index > 0 ? <span aria-hidden="true">/</span> : null}
                        {index < items.length - 1 ? (
                            <Link href={item.href} className="py-1 hover:text-white">{item.name}</Link>
                        ) : (
                            <span aria-current="page">{item.name}</span>
                        )}
                    </li>
                ))}
            </ol>
        </nav>
    );
}

type Props = {
    crumbs: Crumb[];
    crumbsLabel: string;
    title: string;
    /** One `<p>`. */
    intro: ReactNode;
    /** A line under the intro (the live counts). */
    live?: string | null;
    /** The page's picture, beside the title on a wide screen, and what to do first under it. */
    picture?: ReactNode;
    action?: ReactNode;
    jsonLd: JsonLd[];
    children: ReactNode;
};

export default function TextPage({crumbs, crumbsLabel, title, intro, live, picture, action, jsonLd, children}: Props) {
    const head = (
        <header className="page-head">
            <Breadcrumbs items={crumbs} label={crumbsLabel} />
            <h1 className="break-words">{title}</h1>
            {intro}
            {live ? <div className="mt-3"><p className="label">{live}</p></div> : null}
        </header>
    );
    return (
        <div className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: jsonLdHtml(jsonLd)}} />
            {picture ? (
                <div className="grid items-start gap-x-12 gap-y-6 md:grid-cols-2 md:grid-rows-[auto_1fr]">
                    {head}
                    <div className="md:col-start-2 md:row-span-2 md:row-start-1">{picture}</div>
                    {action}
                </div>
            ) : head}
            {children}
        </div>
    );
}

/** One titled section of a text page. */
export function TextSection({id, title, children, className = ""}: {id: string; title: string; children: ReactNode; className?: string}) {
    return (
        <section id={id} aria-labelledby={`${id}-title`} className={`flex scroll-mt-28 flex-col gap-3 ${className}`}>
            <h2 id={`${id}-title`} className="part-title">{title}</h2>
            {children}
        </section>
    );
}

/** How running text looks on these pages. */
export const TEXT_LOOK = "max-w-[44rem] text-[1.0625rem] leading-7 text-ink-200";

export function Paragraphs({items}: {items: string[]}) {
    return (
        <>
            {items.filter(Boolean).map((text, index) => <p key={index} className={TEXT_LOOK}>{text}</p>)}
        </>
    );
}

/** A row of the pages' calls to action. */
export function LinkRow({links}: {links: Array<{href: string; label: string; primary?: boolean}>}) {
    return (
        <div className="flex flex-wrap gap-3 pt-2">
            {links.map((link) => (
                <Link key={link.href} href={link.href} className={link.primary ? "btn btn-main" : "btn btn-second"}>{link.label}</Link>
            ))}
        </div>
    );
}
