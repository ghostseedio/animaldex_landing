"use client";

import {Component, type ReactNode} from "react";

/**
 * A part of a page that may fail without the page failing (hotfix 2026-12-18: a signed-in owner's Talk showed the framework's
 * "Application error: a client-side exception has occurred", which replaces the WHOLE page). Wrap any surface that is an
 * extra on top of a page that works without it: the 3.6 Ark cards (the needs strip, the Circle, the return stack, a reply's
 * order card), the Ark's chat panel, the Talk sidebar. When it throws while drawing (or in a lifecycle method) it draws
 * `fallback` (nothing by default) and the rest of the page carries on; the error goes to the console, named, so it can be
 * read and fixed. A new `resetKey` gives the part another go (a different animal, a different thread).
 *
 * React draws error boundaries only in the browser, so this is a client component; it adds no weight to a page that does
 * not use it.
 */

type Props = {
    /** Which part this is, for the console line: "ark-needs-strip". */
    name: string;
    /** What stands in for the part while it is failed; nothing by default. */
    fallback?: ReactNode;
    /** Told once per failure (close a panel that cannot draw, say). Its own errors are swallowed. */
    onError?: (error: unknown) => void;
    /** A new value tries the part again. */
    resetKey?: unknown;
    children?: ReactNode;
};

type State = {failed: boolean; resetKey: unknown};

export default class SurfaceBoundary extends Component<Props, State> {
    state: State = {failed: false, resetKey: this.props.resetKey};

    static getDerivedStateFromError(): Partial<State> {
        return {failed: true};
    }

    static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
        return Object.is(props.resetKey, state.resetKey) ? null : {failed: false, resetKey: props.resetKey};
    }

    componentDidCatch(error: unknown, info?: {componentStack?: string | null}): void {
        try {
            console.error(`[${this.props.name}] this part failed to draw and was left out; the page carries on.`, error, info?.componentStack ?? "");
        } catch {
            // A console that throws is not a reason to fail twice.
        }
        try {
            this.props.onError?.(error);
        } catch {
            // The part is already failed; its notice must not fail the page.
        }
    }

    render(): ReactNode {
        return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
    }
}
