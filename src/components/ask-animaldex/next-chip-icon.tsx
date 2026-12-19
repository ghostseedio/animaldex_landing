/**
 * The small leading symbol on the "what's next" chip, one per kind, as the app draws them (iOS `AnimalChatNextType.systemImage`):
 * ask a speech bubble, ark a leaf, training a graduation cap, trial a walking figure, catch a camera, see (a picture or film from
 * the Ark) a camera with viewfinder corners, lesson a light bulb, domain a branching arrow, chart a bar chart, order a paw (a real order to give it). 11 px, the chip's colour.
 */

import type {AskNextType} from "@/lib/ask-animaldex/next-chip";

const PATHS: Record<AskNextType, React.ReactNode> = {
    ask: <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-4.2 3.4a.6.6 0 0 1-1-.5V16A2.5 2.5 0 0 1 4 13.5Z" />,
    ark: <path d="M5 19c0-8 4-13 14-14 0 9-4 14-12 14M5 19c2-4 5-7 9-9" />,
    training: <path d="M2 9.5 12 5l10 4.5-10 4.5Zm4 2.6V16c0 1.4 2.7 3 6 3s6-1.6 6-3v-3.9" />,
    trial: <path d="M13 4.5a1.6 1.6 0 1 1-3.2 0 1.6 1.6 0 0 1 3.2 0ZM9.5 21l1.6-6.2L8 12.5l1.2-4.2 3.3-1 2.8 2.7 3 .8M11.1 14.8 15 17l1 4" />,
    catch: <path d="M8.5 5 7.4 7H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2.4l-1.1-2Zm3.5 4.2a3.6 3.6 0 1 1 0 7.2 3.6 3.6 0 0 1 0-7.2Z" />,
    see: <path d="M3 8V5.5A2.5 2.5 0 0 1 5.5 3H8M16 3h2.5A2.5 2.5 0 0 1 21 5.5V8M21 16v2.5a2.5 2.5 0 0 1-2.5 2.5H16M8 21H5.5A2.5 2.5 0 0 1 3 18.5V16M12 8.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z" />,
    lesson: <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3Z" />,
    domain: <path d="M6 3v6a4 4 0 0 0 4 4h5M6 3 3.5 5.5M6 3l2.5 2.5M15 13l-3-3m3 3-3 3m6-9v5m0 0 3-3m-3 3-3-3" />,
    chart: <path d="M4 20V10m6 10V4m6 16v-7m5 7H3" />,
    order: <path d="M8.5 11.5c1.4 0 2.3-1.3 2.3-2.9S10 5.8 8.6 5.8 6.2 7 6.2 8.6s.9 2.9 2.3 2.9Zm7 0c1.4 0 2.3-1.3 2.3-2.9s-.8-2.8-2.2-2.8-2.4 1.2-2.4 2.8.9 2.9 2.3 2.9ZM4.3 15.2c1.2 0 2-.9 2-2.1s-.8-2-1.9-2-2 .9-2 2.1.8 2 1.9 2Zm15.4 0c1.2 0 2-.9 2-2.1s-.8-2-1.9-2-2 .9-2 2.1.8 2 1.9 2ZM12 12.5c-2.6 0-5 3-5 5.3 0 1.6 1.2 2.3 2.7 2.3 1 0 1.5-.4 2.3-.4s1.3.4 2.3.4c1.5 0 2.7-.7 2.7-2.3 0-2.3-2.4-5.3-5-5.3Z" />
};

export default function NextChipIcon({type}: {type: AskNextType}) {
    return (
        <svg viewBox="0 0 24 24" className="h-[11px] w-[11px] shrink-0" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {PATHS[type] ?? PATHS.ask}
        </svg>
    );
}
