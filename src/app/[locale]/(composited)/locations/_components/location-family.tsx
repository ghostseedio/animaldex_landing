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
        <div className="mt-5 grid gap-4 text-base leading-8 text-ink-300 [&_a:hover]:decoration-current [&_a]:font-semibold [&_a]:text-ink-100 [&_a]:underline [&_a]:decoration-white/30 [&_a]:underline-offset-4">
            {groups.map(([label, guides]) => (
                <div key={label}>
                    <h3 className="label">{label}</h3>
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
