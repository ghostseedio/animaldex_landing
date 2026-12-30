/**
 * The Missions screen's placeholder (only shown when this device has no board for the person yet): the Next card and two
 * sections of three rows, in the screen's own shapes, so nothing jumps when the board lands.
 */
export default function MissionsSkeleton() {
    const block = "animate-pulse rounded-2xl bg-white/[0.06] motion-reduce:animate-none";
    return (
        <div className="space-y-8" data-testid="missions-skeleton" aria-hidden="true">
            <div className={`${block} h-52 rounded-control`} />
            <div className="space-y-3">
                <div className={`${block} h-5 w-24`} />
                {[0, 1, 2].map((index) => <div key={index} className={`${block} h-16`} />)}
            </div>
            <div className="space-y-3">
                <div className={`${block} h-5 w-28`} />
                {[0, 1, 2].map((index) => <div key={index} className={`${block} h-16`} />)}
            </div>
        </div>
    );
}
