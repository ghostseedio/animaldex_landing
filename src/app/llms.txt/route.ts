import {loadArkWeek} from "@/lib/ark-week/on";
import {llmsText} from "@/lib/machine-copies/llms";
import {textResponse} from "@/lib/machine-copies/response";

/** /llms.txt: what AnimalDex is and where a program finds its guides as plain text. */
export const dynamic = "force-static";
/** Made again every hour: it follows the switch of the weekly Ark. */
export const revalidate = 3600;

export async function GET() {
    await loadArkWeek();
    return textResponse(llmsText());
}
