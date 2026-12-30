import Link from "@/app/[locale]/_components/link";
import SpeciesPicture from "@/app/[locale]/(composited)/animals/species-picture";
import {SystemsIntelligenceEntry} from "@/data/content-schema";

type SystemsIntelligenceLabels = {
    title: string;
    description?: string;
    systemRole: string;
    specializedHardware: string;
    systemsScript: string;
    strategicInsight: string;
    readSpeciesGuide?: string;
};

type SystemsIntelligenceSectionItem = {
    slug: string;
    name: string;
    entry: SystemsIntelligenceEntry;
    href?: string;
};

type SystemsIntelligenceSectionProps = {
    labels: SystemsIntelligenceLabels;
    items: SystemsIntelligenceSectionItem[];
};

/** How each animal is built and what follows from it: a fold for each, all its words in the page. */
export default function SystemsIntelligenceSection({labels, items}: SystemsIntelligenceSectionProps) {
    if (items.length === 0) {
        return null;
    }

    return (
        <section>
            <h2 className="part-title">{labels.title}</h2>
            {labels.description ? <p className="part-intro">{labels.description}</p> : null}
            <div className="mt-5 max-w-3xl border-t border-white/10">
                {items.map((item) => (
                    <details key={item.slug} className="fold">
                        <summary>
                            <SpeciesPicture slug={item.slug} alt="" fit="contain" className="h-[48px] w-[48px] shrink-0 rounded-full" sizes="48px" />
                            <span className="min-w-0 flex-1">
                                <h3>{item.name}</h3>
                                <span className="block text-[0.9375rem] font-medium leading-5 text-ink-300"><span className="sr-only">{labels.systemRole}: </span>{item.entry.roleTitle}</span>
                            </span>
                        </summary>
                        <dl className="space-y-3 [&_dt]:font-semibold [&_dt]:text-white">
                            {([
                                [labels.specializedHardware, item.entry.specializedHardware],
                                [labels.systemsScript, item.entry.systemsScript],
                                [labels.strategicInsight, item.entry.strategicInsight]
                            ] as const).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                            {item.href && labels.readSpeciesGuide ? <div><dt className="sr-only">{item.name}</dt><dd><Link href={item.href} className="link">{labels.readSpeciesGuide}</Link></dd></div> : null}
                        </dl>
                    </details>
                ))}
            </div>
        </section>
    );
}
