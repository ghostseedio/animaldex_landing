/** English for the credits line's lead-in, until a locale has `seo.dataCredits`. */
const ARK_DATA_CREDITS = "Behaviour timings use AnimalDex's own species data first; gaps are filled from:";
/** The credited datasets (docs/ark/behaviour-flows.md 4.4): names and authors stay as published. */
const ARK_DATASETS = [
    {name: "AnAge (HAGR)", who: "Tacutu et al. 2018", licence: "CC BY 3.0", doi: "https://doi.org/10.1093/nar/gkx1042"},
    {name: "PanTHERIA", who: "Jones et al. 2009", licence: "CC BY 4.0", doi: "https://doi.org/10.1890/08-1494.1"},
    {name: "EltonTraits 1.0", who: "Wilman et al. 2014", licence: "CC BY 4.0", doi: "https://doi.org/10.1890/13-1917.1"}
];

/** The datasets the behaviour timings' gaps come from, credited (owner, 2026-11-23: "yes use them with credit"). */
export default function ArkCredits({lead}: {lead?: string}) {
    return (
        <p className="text-sm leading-6 text-ink-400">
            {lead ?? ARK_DATA_CREDITS}{" "}
            {ARK_DATASETS.map((d, i) => (
                <span key={d.name}>
                    {i ? " · " : ""}
                    <a href={d.doi} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">{d.name}</a> ({d.who}, {d.licence})
                </span>
            ))}
        </p>
    );
}
