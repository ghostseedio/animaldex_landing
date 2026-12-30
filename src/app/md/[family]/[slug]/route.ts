import {movedGuidePath, originalPathOf, renderCopy} from "@/lib/machine-copies/families";
import {pageUrl} from "@/lib/machine-copies/links";
import {copyTargetFor} from "@/lib/machine-copies/paths";
import {changingCopyResponse, copyResponse, missingCopyResponse, movedCopyResponse} from "@/lib/machine-copies/response";

/**
 * One guide as Markdown: "/animals/red-fox.md", through the rewrite in next.config.js. ("/ark/how-it-works.md" has the
 * same shape, but its rules follow switches that are turned without a deploy: that one is kept for an hour.)
 *
 * Written for every request, from data that is already in memory (one to three thousandths of a second). Next could keep
 * the answers, but then it keeps one for every made-up address too, each a file on the disk of a small server: the guide
 * pages have `dynamicParams = false` against that. Whoever asks may keep a copy for a day.
 */
export const dynamic = "force-dynamic";

export async function GET(_request: Request, {params}: {params: {family: string; slug: string}}) {
    const target = copyTargetFor(`/${params.family}/${params.slug}`);
    if (!target) return missingCopyResponse();
    const moved = movedGuidePath(target);
    if (moved) return movedCopyResponse(pageUrl(`${moved}.md`));
    const markdown = await renderCopy(target);
    if (!markdown) return missingCopyResponse();
    return ("page" in target ? changingCopyResponse : copyResponse)(markdown, pageUrl(originalPathOf(target)));
}
