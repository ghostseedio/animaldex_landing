"use client";

import {useEffect, useState} from "react";
import {storePlatformFromUserAgent} from "@/lib/store-platform";
import {DEFAULT_THEME, THEME_COLOR, THEME_STORAGE_KEY, type Theme} from "@/lib/theme";

function readTheme(): Theme {
    return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

/** The browser's own bars take the page's colour. */
function paintBrowser(theme: Theme) {
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute("content", THEME_COLOR[theme]));
}

type ThemeToggleProps = {
    toLightLabel: string;
    toDarkLabel: string;
    className?: string;
};

export default function ThemeToggle({toLightLabel, toDarkLabel, className = ""}: ThemeToggleProps) {
    // The server cannot know the saved choice, so the label starts at the default
    // and is corrected after mount.
    const [theme, setTheme] = useState<Theme>(DEFAULT_THEME);

    useEffect(() => {
        // Choosing another language rebuilds <html> with the server's data-theme and drops what the boot script applied.
        try {
            if (localStorage.getItem(THEME_STORAGE_KEY) === "light") document.documentElement.setAttribute("data-theme", "light");
        } catch {
            // Blocked storage: stay on the default theme.
        }
        const store = storePlatformFromUserAgent(navigator.userAgent, navigator.maxTouchPoints);
        if (store) document.documentElement.setAttribute("data-store", store);
        const saved = readTheme();
        paintBrowser(saved);
        setTheme(saved);
    }, []);

    const next: Theme = theme === "dark" ? "light" : "dark";
    const label = next === "light" ? toLightLabel : toDarkLabel;

    return (
        <button
            type="button"
            onClick={() => {
                document.documentElement.setAttribute("data-theme", next);
                paintBrowser(next);
                try {
                    localStorage.setItem(THEME_STORAGE_KEY, next);
                } catch {
                    // Private mode or blocked storage: the switch still applies for this page.
                }
                setTheme(next);
            }}
            aria-label={label}
            title={label}
            className={`btn-icon ${className}`}
        >
            {/* The icon follows data-theme through CSS rather than state, so it is right
                from first paint, before hydration has read the saved choice. Moon shows
                the current dark theme, matching how the locale toggle shows the current locale. */}
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 light:hidden" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a6.5 6.5 0 0 0 11 11Z" />
            </svg>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="hidden h-5 w-5 light:block" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
            </svg>
        </button>
    );
}
