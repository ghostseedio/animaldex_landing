import {wordList} from "@/lib/page-answers-words";

type Support = "yes" | "limited" | "no";

const apps: Array<{name: string; values: Support[]}> = [
    {name: "AnimalDex", values: ["yes", "yes", "yes", "no", "no", "yes", "yes", "no", "yes", "yes", "yes", "yes", "yes", "yes", "yes", "yes", "yes", "yes"]},
    {name: "iNaturalist", values: ["yes", "yes", "yes", "yes", "limited", "yes", "yes", "yes", "yes", "no", "no", "yes", "no", "no", "limited", "no", "no", "limited"]},
    {name: "Seek", values: ["yes", "yes", "yes", "yes", "yes", "yes", "yes", "no", "yes", "yes", "no", "yes", "no", "limited", "no", "no", "no", "limited"]},
    {name: "Merlin Bird ID", values: ["no", "yes", "no", "no", "yes", "yes", "yes", "no", "yes", "limited", "no", "yes", "no", "limited", "no", "no", "no", "limited"]},
    {name: "Google Lens", values: ["limited", "yes", "yes", "yes", "no", "no", "yes", "no", "limited", "no", "no", "yes", "no", "limited", "no", "no", "no", "no"]},
    {name: "PictureThis", values: ["no", "limited", "limited", "yes", "limited", "yes", "yes", "no", "yes", "no", "no", "limited", "yes", "no", "no", "no", "no", "no"]}
];

/** The app each job points at (brand names, not translated); the job and the reason come from the words. */
const choiceApps = ["Merlin Bird ID", "AnimalDex", "iNaturalist", "iNaturalist", "Seek", "Seek", "iNaturalist", "AnimalDex"];

const markSigns: Record<Support, string> = {yes: "✓", limited: "◐", no: "—"};

/** One mark, with its word for whoever cannot see it. */
function Mark({value, word}: {value: Support; word: string}) {
    const Tag = value === "yes" ? "b" : "span";
    return <Tag role="img" aria-label={word}>{markSigns[value]}</Tag>;
}

/** One table for every screen, its look said once: on a phone the names of the apps stand upright over six narrow columns. */
const tableLook = [
    "mt-3 w-full max-w-4xl table-fixed border-collapse text-center text-[0.9375rem] leading-5",
    "[&_tr]:border-b [&_tr]:border-white/10 [&_th]:font-semibold [&_th]:text-white [&_td]:py-2.5 [&_td]:text-lg [&_td]:text-ink-300",
    "[&_tr>:first-child]:w-[36%] [&_tr>:first-child]:py-2.5 [&_tr>:first-child]:pr-2 [&_tr>:first-child]:text-left md:[&_tr>:first-child]:w-[30%]",
    "[&_tr>:nth-child(2)]:bg-white/[0.06] [&_td>b]:font-bold [&_td>b]:text-primary-400",
    "[&_thead_th]:h-28 [&_thead_th]:pb-2 [&_thead_th]:align-bottom md:[&_thead_th]:h-auto md:[&_thead_th]:pt-2",
    "[&_thead_span]:inline-block [&_thead_span]:rotate-180 [&_thead_span]:whitespace-nowrap [&_thead_span]:[writing-mode:vertical-rl] md:[&_thead_span]:rotate-0 md:[&_thead_span]:[writing-mode:horizontal-tb]"
].join(" ");

/** What each app can do: a row for each thing, a column for each app. */
export function AppComparisonTable({words}: {words: Record<string, string>}) {
    const marks: Record<Support, string> = {yes: words.bestMarkYes, limited: words.bestMarkLimited, no: words.bestMarkNo};
    return (
        <>
            <p className="label-sm mt-5 flex flex-wrap gap-x-4 gap-y-1"><span>{`${markSigns.yes} ${words.bestLegendYes}`}</span><span>{`${markSigns.limited} ${words.bestLegendLimited}`}</span><span>{`${markSigns.no} ${words.bestLegendNo}`}</span></p>
            <table className={tableLook}>
                <thead><tr><th scope="col">{words.bestTableApp}</th>{apps.map(({name}) => <th key={name} scope="col"><span>{name}</span></th>)}</tr></thead>
                <tbody>
                    {wordList(words, "bestCriterion", 18).map((criterion, index) => (
                        <tr key={index}><th scope="row">{criterion}</th>{apps.map(({name, values}) => <td key={name}><Mark value={values[index]} word={marks[values[index]]} /></td>)}</tr>
                    ))}
                </tbody>
            </table>
        </>
    );
}

/** Eight jobs, and the app for each: fold-outs of one name, so opening one closes the last. */
export function AppChooser({words}: {words: Record<string, string>}) {
    return (
        <section className="max-w-3xl">
            <h2 className="part-title">{words.bestChooserTitle}</h2>
            <p className="part-intro">{words.bestChooserLead}</p>
            <div className="mt-5 border-t border-white/10">
                {choiceApps.map((app, index) => (
                    <details key={index} name="app-chooser" className="fold">
                        <summary><h3>{words[`bestChoice${index + 1}Label`]}</h3></summary>
                        <div><p className="label-sm">{words.bestChooserRecommend}</p><p className="text-lg font-semibold text-white">{app}</p><p>{words[`bestChoice${index + 1}Reason`]}</p></div>
                    </details>
                ))}
            </div>
            <p className="label-sm mt-3">{words.bestChooserNote}</p>
        </section>
    );
}
