/**
 * `react-dom` for the apps' Ark panel (`public/ark/ark-ui.js`, scripts/build-ark-bundle.mjs): a sheet the site draws on
 * `document.body` is drawn in `#ark-portals` there instead. The panel's sheet of styles resets the browser's buttons,
 * lists and headings only inside `#ark-ui` and `#ark-portals` (the embed's own page keeps its look), so a sheet put
 * straight on the body showed browser buttons and rows indented on one side (the overheard player, 2026-12-24).
 */
import ReactDOM from "react-dom";
import type {ReactNode, ReactPortal} from "react";

function portals(): HTMLElement {
    let host = document.getElementById("ark-portals");
    if (!host) {
        host = document.createElement("div");
        host.id = "ark-portals";
        document.body.appendChild(host);
    }
    return host;
}

export function createPortal(children: ReactNode, container: Element | DocumentFragment, key?: string | null): ReactPortal {
    return ReactDOM.createPortal(children, container === document.body ? portals() : container, key);
}

export const flushSync = ReactDOM.flushSync;
export default {...ReactDOM, createPortal};
