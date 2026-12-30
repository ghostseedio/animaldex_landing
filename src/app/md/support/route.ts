import {renderCopy} from "@/lib/machine-copies/families";
import {pageUrl} from "@/lib/machine-copies/links";
import {changingCopyResponse, missingCopyResponse} from "@/lib/machine-copies/response";

/** Help: its answers follow a switch that is turned without a deploy (`readSurvivalPublicFlow`). */
export const dynamic = "force-dynamic";

export async function GET() {
    const markdown = await renderCopy({page: "support"});
    return markdown ? changingCopyResponse(markdown, pageUrl("/support")) : missingCopyResponse();
}
