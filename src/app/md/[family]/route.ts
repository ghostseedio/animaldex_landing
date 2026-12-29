import {renderCopy} from "@/lib/machine-copies/families";
import {pageUrl} from "@/lib/machine-copies/links";
import {COPY_PAGES, copyTargetFor, pagePathOf} from "@/lib/machine-copies/paths";
import {copyResponse, missingCopyResponse} from "@/lib/machine-copies/response";

/** One page as Markdown: the two indexes ("/animals.md", "/locations.md") and the pages that are only words. Made at build time. */
export const dynamic = "force-static";
export const dynamicParams = false;

// `family` is a page's name here: folders side by side must share the name of their parameter.
export function generateStaticParams() {
    return COPY_PAGES.map((family) => ({family}));
}

export async function GET(_request: Request, {params}: {params: {family: string}}) {
    const target = copyTargetFor(`/${params.family}`);
    const markdown = target && await renderCopy(target);
    return target && markdown ? copyResponse(markdown, pageUrl(pagePathOf(target))) : missingCopyResponse();
}
