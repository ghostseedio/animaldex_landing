/** "After its release" (`lib/zoo-wait.ts`), under a lesson or Trial button that waits. Nothing for an animal that does not wait. */
export default function ZooWaitAfter({after, className = ""}: {after: string | null | undefined; className?: string}) {
    return after ? <p className={`text-[12px] font-semibold leading-4 text-white/60 ${className}`} data-testid="zoo-wait-after">{after}</p> : null;
}
