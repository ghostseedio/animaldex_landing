import type {MouseEvent} from "react";

/** A tap beside a sheet closes it, also in a browser from before `closedby="any"`. (The sheet's content covers all of it, so a tap on the `<dialog>` itself is one on its backdrop.) */
export function closeOnBackdrop(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) event.currentTarget.close();
}
