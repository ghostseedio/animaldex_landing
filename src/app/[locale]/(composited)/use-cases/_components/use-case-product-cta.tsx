"use client";

import Link from "@/app/[locale]/_components/link";
import {trackEvent} from "@/lib/analytics";
import {uniqueCtaEvents} from "@/lib/instagram-import";

export default function UseCaseProductCta({
    href,
    label,
    event,
    extraEvents = [],
    source,
    variant = "primary"
}: {
    href: string;
    label: string;
    event: string;
    extraEvents?: string[];
    source?: string;
    variant?: "primary" | "secondary";
}) {
    const payload = {
        source: source ?? event,
        cta: label,
        href
    };
    return (
        <Link
            href={href}
            onClick={() => {
                for (const name of uniqueCtaEvents(event, extraEvents)) {
                    trackEvent(name, payload);
                }
            }}
            className={variant === "secondary" ? "btn btn-second btn-sm" : "btn btn-main"}
        >
            {label}
        </Link>
    );
}
