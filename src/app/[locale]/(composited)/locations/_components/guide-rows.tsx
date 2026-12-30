import type {ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";

type GuideRowsProps = {
    id?: string;
    title: string;
    intro: string;
    rows: Array<{
        href: string;
        title: string;
        note: string;
        /** The page exists in English only: an Indonesian page links the English address. */
        englishOnly?: boolean;
    }>;
    /** Under the rows. */
    children?: ReactNode;
};

/** Pages to go on with: a title and one row each, with the row's name as a heading. Nothing without rows or children. */
export default function GuideRows({id, title, intro, rows, children}: GuideRowsProps) {
    if (rows.length === 0 && !children) {
        return null;
    }

    return (
        <section id={id} className="max-w-3xl scroll-mt-24">
            <h2 className="part-title">{title}</h2>
            <p className="part-intro">{intro}</p>
            {rows.length ? (
                <ul className="rows mt-5">
                    {rows.map((row) => (
                        <li key={row.href}>
                            <Link href={row.href} locale={row.englishOnly ? "en" : undefined} className="row">
                                <div className="min-w-0">
                                    <h3 className="font-sans text-[1.0625rem] font-semibold leading-snug text-white">{row.title}</h3>
                                    <p className="mt-0.5 text-[0.9375rem] leading-5 text-ink-300">{row.note}</p>
                                </div>
                            </Link>
                        </li>
                    ))}
                </ul>
            ) : null}
            {children}
        </section>
    );
}
