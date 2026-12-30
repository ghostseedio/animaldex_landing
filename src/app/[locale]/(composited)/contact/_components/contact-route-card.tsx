import Link from "@/app/[locale]/_components/link";
import {contactRouteIcons, type ContactRouteId} from "@/app/[locale]/(composited)/contact/_components/contact-visuals";

export type ContactRouteCardProps = {
    routeId: ContactRouteId;
    label: string;
    heading: string;
    description: string;
    cta: string;
    href: string;
    microcopy?: string;
    featured?: boolean;
};

/** One way to reach us: its plain name, the line under it, what it is for and one button. The page's list says its look. */
export default function ContactRouteCard({routeId, label, heading, description, cta, href, microcopy, featured = false}: ContactRouteCardProps) {
    const Icon = contactRouteIcons[routeId];

    return (
        <li id={routeId}>
            <Icon size={24} />
            <div>
                <h2>{label}</h2>
                <p>{heading}</p>
                <p>{description}</p>
                {microcopy ? <p>{microcopy}</p> : null}
                <Link
                    href={href}
                    className={featured ? "btn btn-main" : "btn btn-second btn-sm"}
                    {...(href.startsWith("http") ? {target: "_blank", rel: "noopener noreferrer"} : {})}
                    {...(href.startsWith("mailto:") ? {"aria-label": `${cta} (${heading})`} : {})}
                >
                    {cta}
                </Link>
            </div>
        </li>
    );
}
