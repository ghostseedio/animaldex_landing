/**
 * The arrow of a `<summary>`, said once on the list around many `<details>`: the same as the site's folds draw
 * (.fold in globals.css), which put a class on each. The summary needs room for it at its end.
 */
export const SUMMARY_ARROW = [
    "[&_summary]:relative [&_summary]:cursor-pointer [&_summary]:list-none [&_summary::-webkit-details-marker]:hidden",
    "after:[&_summary]:absolute after:[&_summary]:[inset-inline-end:0.375rem] after:[&_summary]:h-2 after:[&_summary]:w-2 after:[&_summary]:rotate-45",
    "after:[&_summary]:border-b-2 after:[&_summary]:border-r-2 after:[&_summary]:border-ink-400 after:[&_summary]:content-['']",
    "after:[&_details[open]>summary]:translate-y-1/4 after:[&_details[open]>summary]:-rotate-[135deg]"
].join(" ");
