import {emailConfirmedHeaders, emailConfirmedPage} from "@/lib/email-confirmed-page";

/** Where the link in the app's sign-up email leads: see lib/email-confirmed-page. */
export function GET() {
    return new Response(emailConfirmedPage(), {headers: emailConfirmedHeaders()});
}
