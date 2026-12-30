import "@/app/[locale]/_assets/globals.css";
import React, {ReactNode} from "react";
import {Metadata} from "next";
import {fontClassName, fontCssVariables} from "@/app/fonts";
import GoogleAnalytics from "@/components/analytics/google-analytics";
import JumpEntries from "@/app/_components/jump-entries";
import {getSiteUrl} from "@/lib/site";
import ThemeScript from "@/components/theme/theme-script";
import {THEME_COLOR} from "@/lib/theme";

export const metadata: Metadata = {
    metadataBase: new URL(getSiteUrl()),
    applicationName: "AnimalDex",
    generator: "Next.js",
    other: {
        "apple-itunes-app": "app-id=6761607780"
    },
    colorScheme: "dark light",
    themeColor: THEME_COLOR.dark,
    // The new geometric logo sits at the same file names as the old one: the version query makes browsers refetch.
    icons: {
        icon: [
            {url: "/favicon.svg?v=2026-12", type: "image/svg+xml", sizes: "any"},
            {url: "/favicon.ico?v=2026-12", sizes: "48x48"},
            {url: "/favicon-32x32.png?v=2026-12", sizes: "32x32", type: "image/png"},
            {url: "/favicon-16x16.png?v=2026-12", sizes: "16x16", type: "image/png"}
        ],
        shortcut: "/favicon.ico?v=2026-12",
        apple: "/apple-touch-icon.png?v=2026-12"
    },
    manifest: "/site.webmanifest"
};

export default function PublicLegalLayout({children}: { children: ReactNode }) {
    return (
        <html data-theme="dark" suppressHydrationWarning lang="en">
        <head>
            <ThemeScript />
        </head>
        <body className={`${fontClassName} font-sans font-medium bg-canvas-950`} style={fontCssVariables}>
            <GoogleAnalytics />
            <JumpEntries />
            {children}
        </body>
        </html>
    );
}
