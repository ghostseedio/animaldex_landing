import {renderCopy} from "@/lib/machine-copies/families";
import {pageUrl} from "@/lib/machine-copies/links";
import {COPY_PAGES, copyTargetFor, pagePathOf} from "@/lib/machine-copies/paths";
import {copyResponse, missingCopyResponse} from "@/lib/machine-copies/response";

/**
 * One page as Markdown: the lists of the guides ("/animals.md") and the pages that say what AnimalDex is. Made at build
 * time. (Two of them can change without a deploy and have a route of their own: ../blog and ../support.)
 */
// (Written for every request: some follow the switch of the weekly Ark, and a kept route does not hear of a switch.)
export const dynamic = "force-dynamic";
export const dynamicParams = false;

// `family` is a page's name here: folders side by side must share the name of their parameter.
export function generateStaticParams() {
    return COPY_PAGES.filter((page) => !page.includes("/") && page !== "blog" && page !== "support").map((family) => ({family}));
}

export async function GET(_request: Request, {params}: {params: {family: string}}) {
    const target = copyTargetFor(`/${params.family}`);
    const markdown = target && await renderCopy(target);
    return target && markdown ? copyResponse(markdown, pageUrl(pagePathOf(target))) : missingCopyResponse();
}
