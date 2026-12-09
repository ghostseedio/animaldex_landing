import MissionsSkeleton from "@/components/missions/missions-skeleton";

export default function MissionsLoading() {
    return (
        <div className="mx-auto w-full max-w-xl pt-12">
            <MissionsSkeleton />
        </div>
    );
}
