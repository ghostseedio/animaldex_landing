import NotFoundBody from "@/app/[locale]/_components/not-found-body";

export {metadata} from "@/app/[locale]/not-found";

// A capture, binder, debate or message there is none of. (Without this file the error screen beside it would catch it,
// "Something went wrong".)
export default function AppNotFound() {
    return <NotFoundBody framed />;
}
