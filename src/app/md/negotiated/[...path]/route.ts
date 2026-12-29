import {originalPathOf, renderCopy} from "@/lib/machine-copies/families";
import {pageUrl} from "@/lib/machine-copies/links";
import {copyTargetFor, markdownPathFor, pagePathOf} from "@/lib/machine-copies/paths";
import {missingCopyResponse, negotiatedCopyResponse} from "@/lib/machine-copies/response";

/**
 * A guide's Markdown at the guide's own address, for a request that asked for that type: the middleware sends
 * "/animals/red-fox" with `Accept: text/markdown` here. Never stored anywhere, so it is written for every request.
 */
export const dynamic = "force-dynamic";

export async function GET(_request: Request, {params}: {params: {path: string[]}}) {
    const target = copyTargetFor(`/${params.path.join("/")}`);
    const copyPath = target && markdownPathFor(pagePathOf(target));
    const markdown = target && await renderCopy(target);
    return target && copyPath && markdown
        ? negotiatedCopyResponse(markdown, pageUrl(originalPathOf(target)), pageUrl(copyPath))
        : missingCopyResponse(false);
}
