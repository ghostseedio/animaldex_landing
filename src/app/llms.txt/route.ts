import {loadArkWeek} from "@/lib/ark-week/on";
import {llmsText} from "@/lib/machine-copies/llms";
import {textResponse} from "@/lib/machine-copies/response";

/** /llms.txt: what AnimalDex is and where a program finds its guides as plain text. */
/** Written for every request: it follows the switch of the weekly Ark at once, and a kept route does not hear of a switch. */
export const dynamic = "force-dynamic";

export async function GET() {
    await loadArkWeek();
    return textResponse(llmsText());
}
