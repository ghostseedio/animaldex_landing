"use client";

import {useAppFeatureFlag} from "@/components/use-app-feature-flag";

/**
 * With the weekly Ark there for everybody (`one_ark_everybody`), the signed-in pages show nothing of the Ark of before: no alive tag, no band,
 * no panel. Off, they are as ever. What it cost or gave stays in the list of Credits.
 */
export const useOldArkRests = (): boolean => useAppFeatureFlag("one_ark_everybody");
