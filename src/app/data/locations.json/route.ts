import {locationsData} from "@/lib/machine-copies/indexes";
import {dataResponse} from "@/lib/machine-copies/response";

/** Every location guide as data, for scripts and AI assistants. Made at build time: it changes with a deploy only. */
export const dynamic = "force-static";

export function GET() {
    return dataResponse(locationsData());
}
