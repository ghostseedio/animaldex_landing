import "react";

/**
 * The browser's own menus, sheets and fold-outs (docs/design/site-look.md), in attributes that the types of React 18 and
 * TypeScript 4.9 do not know. React writes an attribute it does not know as it stands, so these are in lower case.
 * What only newer browsers have is optional here: whoever calls it asks first.
 */
declare module "react" {
    interface HTMLAttributes<T> {
        popover?: "auto" | "manual";
    }

    interface ButtonHTMLAttributes<T> {
        popovertarget?: string;
        popovertargetaction?: "toggle" | "show" | "hide";
        /** With `command`: what the button does to a dialog, without a script. */
        commandfor?: string;
        command?: "show-modal" | "close";
    }

    interface DialogHTMLAttributes<T> {
        closedby?: "any" | "closerequest" | "none";
    }

    interface DetailsHTMLAttributes<T> {
        /** Fold-outs of one name: opening one closes the others. */
        name?: string;
    }

    interface FormHTMLAttributes<T> {
        /** What a form does, for an AI agent in the reader's browser (WebMCP, a draft). */
        toolname?: string;
        tooldescription?: string;
    }

    interface InputHTMLAttributes<T> {
        toolparamdescription?: string;
    }
}

declare global {
    interface HTMLElement {
        showPopover?(): void;
        hidePopover?(): void;
    }

    interface Window {
        /** The Navigation API: the browser's history, entry by entry. */
        navigation?: {
            readonly currentEntry: {readonly key: string} | null;
            addEventListener(type: "navigate", listener: (event: {navigationType: string}) => void): void;
            removeEventListener(type: "navigate", listener: (event: {navigationType: string}) => void): void;
        };
    }
}
