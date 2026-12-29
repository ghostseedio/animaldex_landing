"use client";

import {useState} from "react";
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

/** The app each chooser job points at (brand names, not translated); the job and the reason come from the words. */
const choiceApps = ["Merlin Bird ID", "AnimalDex", "iNaturalist", "iNaturalist", "Seek", "Seek", "iNaturalist", "AnimalDex"];

/** The three marks: yes, limited, no. Their look stands on the block around them, for there are over two hundred. */
const marksLook = [
    "[&_b]:inline-flex [&_b]:h-7 [&_b]:w-7 [&_b]:items-center [&_b]:justify-center [&_b]:rounded-full [&_b]:bg-emerald-500/20 [&_b]:font-black [&_b]:text-emerald-300",
    "[&_i]:inline-flex [&_i]:h-7 [&_i]:w-7 [&_i]:items-center [&_i]:justify-center [&_i]:rounded-full [&_i]:bg-amber-500/20 [&_i]:font-black [&_i]:not-italic [&_i]:text-amber-300",
    "[&_s]:text-ink-400 [&_s]:no-underline"
].join(" ");

function Mark({value, words}: {value: Support; words: Record<string, string>}) {
    if (value === "yes") return <b aria-label={words.bestMarkYes}>✓</b>;
    if (value === "limited") return <i aria-label={words.bestMarkLimited}>◐</i>;
    return <s aria-label={words.bestMarkNo}>—</s>;
}

const tableLook = [
    "w-full min-w-[104rem] border-collapse text-center text-sm",
    "[&_thead_th+th]:min-w-[6rem] [&_thead_th+th]:px-3 [&_thead_th+th]:py-5 [&_thead_th+th]:text-xs [&_thead_th+th]:font-bold [&_thead_th+th]:uppercase [&_thead_th+th]:tracking-[0.08em] [&_thead_th+th]:text-ink-200",
    "[&_tbody>tr]:border-b [&_tbody>tr]:border-line-300/60 [&_tbody>tr:last-child]:border-0 [&_tbody>tr:hover]:bg-white/[0.025]",
    "[&_tbody_th]:sticky [&_tbody_th]:left-0 [&_tbody_th]:z-10 [&_tbody_th]:px-5 [&_tbody_th]:py-5 [&_tbody_th]:text-left [&_tbody_th]:text-base [&_tbody_th]:font-bold [&_tbody_th]:text-white",
    "[&_td]:px-3 [&_td]:py-5"
].join(" ");

const phoneLook = [
    "grid gap-2 md:hidden",
    "[&>details]:border [&>details]:border-line-300 [&>details]:bg-surface-900/60 [&>details]:px-4 [&>details]:py-3 [&_summary]:cursor-pointer [&_summary]:font-bold [&_summary]:text-white",
    "[&_details>div]:mt-3 [&_details>div]:grid [&_details>div]:grid-cols-2 [&_details>div]:gap-2 [&_details>div]:text-xs [&_details>div]:text-ink-200",
    "[&_p]:flex [&_p]:items-center [&_p]:justify-between [&_p]:gap-2"
].join(" ");

export function AppComparisonTable({words}: {words: Record<string, string>}) {
    const criteria = wordList(words, "bestCriterion", 18);
    return (
        <div className={`space-y-3 ${marksLook}`}>
            <p className="text-sm text-ink-300 md:hidden">{words.bestTapApp}</p>
            <div className="hidden overflow-x-auto  border border-line-300 bg-surface-900/75 shadow-2xl md:block">
                <table className={tableLook}>
                    <thead><tr className="border-b border-line-300 bg-surface-800/95"><th scope="col" className="sticky left-0 z-20 min-w-[11rem] bg-surface-800 px-5 py-5 text-left font-display text-lg text-white">{words.bestTableApp}</th>{criteria.map((criterion, index) => <th key={index} scope="col">{criterion}</th>)}</tr></thead>
                    <tbody>{apps.map((app) => <tr key={app.name} className={app.name === "AnimalDex" ? "bg-primary-500/[0.045]" : undefined}><th scope="row" className={app.name === "AnimalDex" ? "bg-[#142219]" : "bg-surface-900"}>{app.name}</th>{app.values.map((value, index) => <td key={index}><Mark value={value} words={words} /></td>)}</tr>)}</tbody>
                </table>
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-ink-300"><span><Mark value="yes" words={words} /> {words.bestLegendYes}</span><span><Mark value="limited" words={words} /> {words.bestLegendLimited}</span><span><Mark value="no" words={words} /> {words.bestLegendNo}</span></div>
            <div className={phoneLook}>{apps.map((app) => <details key={app.name}><summary>{app.name}</summary><div>{criteria.map((criterion, index) => <p key={index}>{`${criterion} `}<Mark value={app.values[index]} words={words} /></p>)}</div></details>)}</div>
        </div>
    );
}

export function AppChooser({words}: {words: Record<string, string>}) {
    const choices = choiceApps.map((app, index) => ({label: words[`bestChoice${index + 1}Label`], app, reason: words[`bestChoice${index + 1}Reason`]}));
    const [selected, setSelected] = useState(choices[0]);
    return (
        <section className="overflow-hidden  border border-violet-400/25 bg-gradient-to-br from-violet-500/10 via-surface-900 to-primary-500/10">
            <div className="grid lg:grid-cols-[1fr_0.8fr]">
                <div className="p-6 md:p-10"><p className="text-xs font-black uppercase tracking-[0.2em] text-violet-300">{words.bestChooserEyebrow}</p><h2 className="mt-2 font-display text-3xl font-bold text-white md:text-5xl">{words.bestChooserTitle}</h2><p className="mt-3 text-ink-200">{words.bestChooserLead}</p><div className="mt-7 flex flex-wrap gap-2">{choices.map((choice) => <button key={choice.label} type="button" onClick={() => setSelected(choice)} aria-pressed={selected.label === choice.label} className={`rounded-full border px-4 py-2.5 text-sm font-semibold transition ${selected.label === choice.label ? "border-violet-300 bg-violet-400 text-canvas-950" : "border-line-300 bg-canvas-950/40 text-ink-100 hover:border-violet-400/50"}`}>{choice.label}</button>)}</div></div>
                <div className="flex min-h-72 flex-col justify-center border-t border-line-300 bg-canvas-950/30 p-7 lg:border-l lg:border-t-0 md:p-10"><p className="text-xs font-black uppercase tracking-[0.2em] text-primary-200">{words.bestChooserRecommend}</p><p className="mt-3 font-display text-4xl font-bold text-white">{selected.app}</p><p className="mt-4 text-lg leading-8 text-ink-200">{selected.reason}</p><p className="mt-6 text-xs text-ink-400">{words.bestChooserNote}</p></div>
            </div>
        </section>
    );
}
