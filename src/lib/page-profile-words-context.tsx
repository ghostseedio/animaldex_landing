"use client";

import {createContext, useContext, type ReactNode} from "react";
import {PAGE_PROFILE_WORDS_EN, type PageProfileWords} from "@/lib/page-profile-words";

/**
 * The `pageProfile` words for a part of a page that sits several client layers
 * below the server page that read the locale (Apply It Your Way, opened from a
 * fused Power several components down from a species page's growth card). A
 * component also takes a `words` prop, which wins; with neither, English.
 */
const PageProfileWordsContext = createContext<PageProfileWords>(PAGE_PROFILE_WORDS_EN);

export function PageProfileWordsProvider({words, children}: {words: PageProfileWords; children: ReactNode}) {
    return <PageProfileWordsContext.Provider value={words}>{children}</PageProfileWordsContext.Provider>;
}

export function usePageProfileWords(): PageProfileWords {
    return useContext(PageProfileWordsContext);
}
