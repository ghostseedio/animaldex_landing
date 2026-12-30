"use client";

import {useEffect, useState} from "react";

import {MINIMUM_TOC_SECTIONS} from "@/app/[locale]/(composited)/blog/_components/article-toc-config";

type TocItem = {id: string; title: string};

/**
 * What an article holds, as links to its parts: beside the text on a wide screen, where the part on screen is marked,
 * and folded away over the text on a narrow one. An article of one or two parts has none.
 */

// How the links look, said once on their list: the contents stand in every article twice, for a phone and for the side.
const sideLinks = [
    "[&_a]:block [&_a]:border-l-2 [&_a]:border-transparent [&_a]:py-1.5 [&_a]:pl-3 [&_a]:text-sm [&_a]:leading-5 [&_a]:text-ink-300",
    "[&_a:hover]:text-white [&_a[aria-current]]:border-primary-400 [&_a[aria-current]]:text-white"
].join(" ");
const foldLinks = "list-decimal pl-6 [&_a]:block [&_a]:py-2.5 [&_a]:leading-6";

function useActiveSection(items: TocItem[]) {
    const [activeId, setActiveId] = useState<string | null>(null);

    useEffect(() => {
        if (!items.length || typeof IntersectionObserver === "undefined") return undefined;

        const visible = new Set<string>();
        const observer = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    if (entry.isIntersecting) visible.add(entry.target.id);
                    else visible.delete(entry.target.id);
                }
                // The topmost heading currently on screen wins, so the rail
                // never jumps back to a section the reader has scrolled past.
                const current = items.find((item) => visible.has(item.id));
                if (current) setActiveId(current.id);
            },
            {rootMargin: "-88px 0px -65% 0px", threshold: 0}
        );

        for (const item of items) {
            const element = document.getElementById(item.id);
            if (element) observer.observe(element);
        }

        return () => observer.disconnect();
    }, [items]);

    return activeId;
}

export function ArticleTocRail({items, label}: {items: TocItem[]; label: string}) {
    const activeId = useActiveSection(items);

    if (items.length < MINIMUM_TOC_SECTIONS) return null;

    return (
        <nav aria-label={label} className="sticky top-24">
            <p className="label">{label}</p>
            <ol className={`mt-3 max-h-[calc(100vh-10rem)] overflow-y-auto border-l border-white/10 ${sideLinks}`}>
                {items.map((item) => (
                    <li key={item.id}>
                        <a href={`#${item.id}`} aria-current={item.id === activeId ? "true" : undefined}>{item.title}</a>
                    </li>
                ))}
            </ol>
        </nav>
    );
}

export function ArticleTocInline({items, label}: {items: TocItem[]; label: string}) {
    if (items.length < MINIMUM_TOC_SECTIONS) return null;

    return (
        <details className="fold lg:hidden">
            <summary>{label}</summary>
            <ol className={foldLinks}>
                {items.map((item) => <li key={item.id}><a href={`#${item.id}`}>{item.title}</a></li>)}
            </ol>
        </details>
    );
}
