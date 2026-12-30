import type {ReactNode} from "react";
import {pageTitle} from "@/loaders/app-page-title";

/** The page runs in the browser and cannot name itself. */
export const generateMetadata = pageTitle("appShell.credits");

export default function BillingReturnLayout({children}: {children: ReactNode}) {
    return children;
}
