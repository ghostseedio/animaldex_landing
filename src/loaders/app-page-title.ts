import "server-only";
import * as React from "react";
import type {Metadata} from "next";
import {loadLocaleMessages} from "@/loaders/locale";

type PageArguments = {params: {locale: string}};

function wordAt(messages: unknown, path: string): string | null {
    const found = path.split(".").reduce<unknown>(
        (current, key) => current && typeof current === "object" ? (current as Record<string, unknown>)[key] : undefined,
        messages
    );
    return typeof found === "string" && found.trim() ? found.trim() : null;
}

/** "Account · Settings" from the paths of two words, in the reader's language. Null when none of them can be read. */
export async function joinedWords(locale: string, ...paths: string[]): Promise<string | null> {
    const messages = await loadLocaleMessages(locale).catch(() => null);
    return paths.map((path) => wordAt(messages, path)).filter(Boolean).join(" · ") || null;
}

/** The same as a page's title; none when the words cannot be read, so the site's own stays. */
export async function titleFromWords(locale: string, ...paths: string[]): Promise<Metadata> {
    const title = await joinedWords(locale, ...paths);
    return title ? {title} : {};
}

/**
 * A signed-in page's name in the browser's tab, its history and its bookmarks, from the word the page has for itself already:
 *
 *     export const generateMetadata = pageTitle("appShell.collection");
 *
 * Without one, every page of the app was called what the home page is called.
 */
export function pageTitle(...paths: string[]) {
    return ({params}: PageArguments) => titleFromWords(params.locale, ...paths);
}

/**
 * One read for a page and for its name: asked twice while one page is drawn, it answers both from the first. (`cache` of the
 * React that Next brings along; the types this site has for React, and the React the tests run in, do not know it.)
 */
export const readOnce: <Read extends (...given: never[]) => unknown>(read: Read) => Read =
    (React as unknown as {cache?: <Read>(read: Read) => Read}).cache ?? ((read) => read);
