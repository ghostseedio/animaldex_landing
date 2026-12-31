"use client";

import dynamic from "next/dynamic";

/** The 3D world, in a file of its own: the page of the week does not open it, and does not load it either. */
const ArkView = dynamic(() => import("@/app/[locale]/(composited)/ark/ark-view"));
export default ArkView;
