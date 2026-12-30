import Link from "@/app/[locale]/_components/link";

type NextLinksProps = {
    title: string;
    intro?: string;
    links: Array<{href: string; label: string; note?: string}>;
    className?: string;
};

/** Where to go next: a title and plain rows, one link each (docs/design/site-look.md). */
export default function NextLinks({title, intro, links, className = ""}: NextLinksProps) {
    return (
        <section className={`max-w-3xl ${className}`}>
            <h2 className="part-title">{title}</h2>
            {intro ? <p className="part-intro">{intro}</p> : null}
            <ul className="rows mt-5">
                {links.map((link) => (
                    <li key={link.href}>
                        <Link href={link.href} className="row">
                            <span className="min-w-0">
                                <span className="block text-[1.0625rem] font-semibold text-white">{link.label}</span>
                                {link.note ? <span className="mt-0.5 block text-[0.9375rem] leading-5 text-ink-300">{link.note}</span> : null}
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}
