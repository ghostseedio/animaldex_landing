"use client";

import {Fragment} from "react";
import Link from "@/app/[locale]/_components/link";

/** A guide in a list of links; `1` when it exists in English only, so that an Indonesian page links the English address. */
export type GuideLink = [slug: string, name: string, englishOnly?: 1];

type LocationFamilyProps = {
    /** "Part of", "Guides inside Indonesia", "Nearest guides", each with its guides. */
    groups: [label: string, guides: GuideLink[]][];
};

/** The guides around, inside and next to this one, as plain links. */
export default function LocationFamily({groups}: LocationFamilyProps) {
    return (
        <div className="grid gap-4 border border-line-300 bg-surface-900/75 p-5 text-base leading-8 text-ink-100 [&_a:hover]:text-primary-200 [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:text-ink-400">
            {groups.map(([label, guides]) => (
                <div key={label}>
                    <h3>{label}</h3>
                    <p>
                        {guides.map(([slug, name, englishOnly], index) => (
                            <Fragment key={slug}>
                                {index ? ", " : ""}
                                <Link href={`/locations/${slug}`} locale={englishOnly ? "en" : undefined}>{name}</Link>
                            </Fragment>
                        ))}
                    </p>
                </div>
            ))}
        </div>
    );
}
