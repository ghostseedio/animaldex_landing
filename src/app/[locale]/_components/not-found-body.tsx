"use client";

import {useEffect} from "react";
import {usePathname} from "next/navigation";
import {THEME_STORAGE_KEY} from "@/lib/theme";
import Link from "@/app/[locale]/_components/link";
import StoreLink from "@/components/store/store-link";
import {storeLinks} from "@/lib/store-links";

const notFoundCopy = {
    en: {
        eyebrow: "Off the trail",
        title: "This page wandered off",
        description: "We tracked it as far as we could, but the trail goes cold here. It may have moved, or it never lived in this habitat.",
        button: "Back home",
        talk: "Talk to an animal",
        // A dead chat link: the animal may live under another name in the picker.
        talkFind: "Find {animal} in the picker",
        // Every 404 shares this page, so it only allows for a shared post or profile.
        shared: "If someone shared this with you, its owner may have made it private or removed it.",
        explore: "Or pick up a fresh trail",
        links: [
            {href: "/animals", label: "Browse animals"},
            {href: "/how-it-works", label: "How it works"},
            {href: "/blog", label: "Articles"}
        ]
    },
    id: {
        eyebrow: "Keluar jalur",
        title: "Halaman ini tersesat",
        description: "Kami sudah melacaknya sejauh mungkin, tetapi jejaknya hilang di sini. Mungkin sudah pindah, atau memang tidak pernah ada di habitat ini.",
        button: "Kembali ke beranda",
        talk: "Bicara dengan hewan",
        talkFind: "Cari {animal} di daftar hewan",
        shared: "Jika seseorang membagikan ini kepadamu, pemiliknya mungkin telah menjadikannya privat atau menghapusnya.",
        explore: "Atau ikuti jejak baru",
        links: [
            {href: "/animals", label: "Jelajahi hewan"},
            {href: "/how-it-works", label: "Cara kerjanya"},
            {href: "/blog", label: "Artikel"}
        ]
    }
} as const;

/** `framed`: the page around it has a `<main>` of its own (Talk, the web app). */
export default function NotFoundBody({framed = false}: {framed?: boolean}) {
    const Frame = framed ? "div" : "main";
    const pathname = usePathname();
    const locale = pathname === "/id" || pathname.startsWith("/id/") ? "id" : "en";
    const t = notFoundCopy[locale];
    // On a dead /talk/<slug>, offer that animal by name in the picker.
    const talkSlug = /^(?:\/id)?\/talk\/([a-z0-9-]+)/.exec(pathname ?? "")?.[1] ?? null;
    const talkName = talkSlug ? talkSlug.split("-").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ") : null;

    // A 404 is client-rendered after the document has loaded, which rebuilds <html>
    // with the server's data-theme and drops what the boot script applied.
    useEffect(() => {
        try {
            if (localStorage.getItem(THEME_STORAGE_KEY) === "light") {
                document.documentElement.setAttribute("data-theme", "light");
            }
        } catch {
            // Blocked storage: stay on the default theme.
        }
    }, []);

    return (
        <Frame className="page grid min-h-[100svh] content-center items-center gap-x-16 gap-y-6 pt-8 md:grid-cols-[minmax(0,44rem)_minmax(0,20rem)] md:pt-12">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/welcome/little-owl.webp" alt="" width={250} height={250} className="h-auto w-36 md:order-last md:w-full" />
            <div>
                <div className="page-head">
                    <div className="mb-2"><p className="label">404 · {t.eyebrow}</p></div>
                    <h1>{t.title}</h1>
                    <p>{t.description}</p>
                </div>
                {/* Talking first (WEB-35), home second. */}
                <div className="mt-6 flex flex-wrap gap-3">
                    <Link href="/talk" className="btn btn-main">{talkName ? t.talkFind.replace("{animal}", talkName) : t.talk}</Link>
                    <Link href="/" className="btn btn-second">{t.button}</Link>
                </div>
                <nav aria-labelledby="not-found-explore" className="mt-10 max-w-md">
                    <h2 id="not-found-explore" className="label">{t.explore}</h2>
                    <ul className="rows mt-2">
                        {t.links.map((link) => (
                            <li key={link.href}><Link href={link.href} className="row font-semibold text-white">{link.label}</Link></li>
                        ))}
                    </ul>
                </nav>
                <p className="mt-8 max-w-[36rem] text-ink-300">{t.shared}</p>
                <p className="-ml-4 mt-1 flex flex-wrap">
                    {storeLinks.map((link) => (
                        <StoreLink
                            key={link.store}
                            store={link.store}
                            placement="not_found"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-text underline decoration-white/30 underline-offset-[6px]"
                        >
                            {link.name}
                        </StoreLink>
                    ))}
                </p>
            </div>
        </Frame>
    );
}
