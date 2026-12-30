import {Suspense} from "react";
import {AppPage} from "@/app/[locale]/(authenticated)/app/_components/app-ui";
import MissionsBoardView from "@/components/missions/missions-board";
import MissionEventsSection from "./mission-events";
import {pageTitle} from "@/loaders/app-page-title";

export const generateMetadata = pageTitle("appShell.missions");

/** An async server component inside Suspense (this project's React types only know synchronous ones). */
const MissionEvents = MissionEventsSection as unknown as (props: {locale: string}) => JSX.Element;

/**
 * Missions (3.4 C34-MISSIONS): the board is one client read (`missions_v2`) that shows the person's last board from this device
 * at once and never holds the page; nothing here is awaited before the first paint. Events, where they are on, stream in after it.
 */
export default function MissionsPage({params}: {params: {locale: string}}) {
    return (
        <AppPage>
            <MissionsBoardView />
            <Suspense fallback={null}>
                <MissionEvents locale={params.locale} />
            </Suspense>
        </AppPage>
    );
}
