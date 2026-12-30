import {redirect} from "next/navigation";
import {getLocalePath} from "@/lib/site";

/** Earnings stand on "Your shop & earnings": one page, as in the iPhone app. Links in older e-mails still come here. */
export default function EarningsPage({params}: {params: {locale: string}}) {
    redirect(getLocalePath(params.locale, "/app/shop"));
}
