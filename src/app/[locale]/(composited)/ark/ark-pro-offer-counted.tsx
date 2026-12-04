"use client";

import {setArkProOfferCounter} from "@/ark-scene/pro-gate";
import {trackArk} from "@/lib/ark-measure-client";

/**
 * The Pro offer for pages other than the Ark (`ark-pro-offer.tsx`), counted: importing this hands the gate the counter
 * (on the Ark page `ark-growth.tsx` does, with the page's own). Not imported by anything the Ark page loads, so the
 * page's counter stays in the page's first JavaScript only (`ark-page-weight.test.ts`).
 */
setArkProOfferCounter((event, reason) => trackArk(event, {detail: reason}));

export {default, ARK_PRO_OFFER_ENGLISH} from "@/app/[locale]/(composited)/ark/ark-pro-offer";
