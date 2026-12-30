import {renderCopy} from "@/lib/machine-copies/families";
import {pageUrl} from "@/lib/machine-copies/links";
import {changingCopyResponse, missingCopyResponse} from "@/lib/machine-copies/response";

/** The list of the articles: the admin publishes them without a deploy. */
export const dynamic = "force-dynamic";

export async function GET() {
    const markdown = await renderCopy({page: "blog"});
    return markdown ? changingCopyResponse(markdown, pageUrl("/blog")) : missingCopyResponse();
}
