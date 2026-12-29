import {llmsText} from "@/lib/machine-copies/llms";
import {textResponse} from "@/lib/machine-copies/response";

/** /llms.txt: what AnimalDex is and where a program finds its guides as plain text. */
export const dynamic = "force-static";

export function GET() {
    return textResponse(llmsText());
}
