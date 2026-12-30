import NotFoundBody from "@/app/[locale]/_components/not-found-body";

export {metadata} from "@/app/[locale]/not-found";

// A chat with an animal there is none of: the site's own page for an address that does not exist, which offers the picker
// with that name. (Without this file the error screen beside it would catch it, "Something went wrong".)
export default function TalkNotFound() {
    return (
        // Talk stands still and its parts scroll, so this page scrolls in here.
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <NotFoundBody framed />
        </div>
    );
}
