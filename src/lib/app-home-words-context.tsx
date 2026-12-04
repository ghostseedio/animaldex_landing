"use client";

import {createContext, useContext, type ReactNode} from "react";
import {APP_HOME_WORDS_EN, type AppHomeWords} from "@/lib/app-home-words";

/**
 * The `appHome` words for a whole page: a server page (explore, collection)
 * reads the locale and wraps its output in this provider, so the posts, the
 * lesson videos, the binders and System Dynamics several client layers down
 * get them without each parent passing a prop. A component also takes a
 * `words` prop, which wins; with neither, English.
 */
const AppHomeWordsContext = createContext<AppHomeWords>(APP_HOME_WORDS_EN);

export function AppHomeWordsProvider({words, children}: {words: AppHomeWords; children: ReactNode}) {
    return <AppHomeWordsContext.Provider value={words}>{children}</AppHomeWordsContext.Provider>;
}

export function useAppHomeWords(): AppHomeWords {
    return useContext(AppHomeWordsContext);
}
