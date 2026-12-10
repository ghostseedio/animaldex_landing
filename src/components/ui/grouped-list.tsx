import type {ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";

/**
 * C34-PROFILE (CONTRACT §1): the new card sheets' grouped rows for Profile, Stats and Shop & earnings. One surface (the
 * level sheet's row colour), one radius (16) for every group, rows joined by hairlines inset 16 from the leading edge,
 * rows at least 52 tall with 16 inner padding, a small semibold secondary header above each group with its ⓘ trailing.
 * One accent per screen: lime only on the single primary button and on progress bars; numbers are white.
 */

export const GROUP_SURFACE = "bg-white/[0.06]";
export const NEON = "#A7F432";

/** A header (title + trailing ⓘ) over one rounded group. No header when `title` is empty. */
export function GroupSection({title, info, children, className = "", testId}: {title?: string; info?: ReactNode; children: ReactNode; className?: string; testId?: string}) {
    return (
        <section className={`px-4 ${className}`} data-testid={testId}>
            {title ? (
                <div className="mb-2 flex min-h-5 items-center justify-between gap-3 px-1">
                    <h3 className="text-[14px] font-semibold leading-5 text-white/60">{title}</h3>
                    {info ?? null}
                </div>
            ) : null}
            <div className={`overflow-hidden rounded-card ${GROUP_SURFACE}`}>{children}</div>
        </section>
    );
}

/** The hairline between two rows of a group, inset 16 (more when the row has a leading icon). */
export function GroupDivider({inset = 16}: {inset?: number}) {
    return <div aria-hidden="true" className="h-px bg-white/[0.08]" style={{marginLeft: inset}} />;
}

/** Rows with hairlines between them (falsy children dropped first, so a hidden row never leaves a double line). */
export function GroupRows({children, inset = 16}: {children: ReactNode[]; inset?: number}) {
    const rows = children.filter(Boolean);
    return (
        <>
            {rows.map((row, index) => (
                <div key={index}>
                    {index > 0 ? <GroupDivider inset={inset} /> : null}
                    {row}
                </div>
            ))}
        </>
    );
}

export function Chevron() {
    return (
        <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-white/35" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m8 5 5 5-5 5" />
        </svg>
    );
}

/**
 * One row: optional leading icon in a 32 circle, a title (and a second line), a trailing value, a chevron when it
 * opens something. A link, a button, or plain.
 */
export function GroupRow({icon, title, detail, value, valueNode, href, onClick, chevron, testId, external = false}: {
    icon?: ReactNode;
    title: ReactNode;
    detail?: ReactNode;
    value?: ReactNode;
    /** A richer trailing element (a badge), drawn after `value`. */
    valueNode?: ReactNode;
    href?: string;
    onClick?: () => void;
    chevron?: boolean;
    testId?: string;
    external?: boolean;
}) {
    const opens = Boolean(href || onClick);
    const inner = (
        <>
            {icon ? <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/[0.08] text-white">{icon}</span> : null}
            <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-medium leading-5 text-white">{title}</span>
                {detail ? <span className="mt-0.5 block text-[13px] leading-[18px] text-white/60">{detail}</span> : null}
            </span>
            {value !== undefined && value !== null && value !== "" ? <span className="max-w-[45%] shrink-0 truncate text-right text-[15px] font-medium tabular-nums text-white/60">{value}</span> : null}
            {valueNode ?? null}
            {chevron ?? opens ? <Chevron /> : null}
        </>
    );
    const look = "flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left";
    const hover = "transition-colors hover:bg-white/[0.04] active:bg-white/[0.08] focus-visible:outline-none focus-visible:bg-white/[0.06]";
    if (href && external) return <a href={href} target="_blank" rel="noopener noreferrer" className={`${look} ${hover}`} data-testid={testId}>{inner}</a>;
    if (href) return <Link href={href} className={`${look} ${hover}`} data-testid={testId}>{inner}</Link>;
    if (onClick) return <button type="button" onClick={onClick} className={`${look} ${hover}`} data-testid={testId}>{inner}</button>;
    return <div className={look} data-testid={testId}>{inner}</div>;
}

/** The screen's one primary button (capsule, 56 high, lime, dark 17 semibold label, optional leading icon). */
export const PRIMARY_CAPSULE = "flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-primary-400 px-6 text-[17px] font-semibold leading-none text-black transition-colors hover:bg-primary-300 active:bg-primary-500 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300";
/** A secondary capsule (44 high, surface fill, white label). */
export const SECONDARY_CAPSULE = "flex min-h-11 items-center justify-center gap-2 rounded-full bg-white/[0.1] px-5 text-[15px] font-semibold leading-none text-white transition-colors hover:bg-white/[0.14] active:bg-white/[0.18] disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/40";

/** A big number in the display font with its small label under it. */
export function HeroNumber({value, label, info}: {value: string; label: string; info?: ReactNode}) {
    return (
        <div className="min-w-0 flex-1">
            <p className="font-display text-[46px] font-bold leading-[1] tabular-nums text-white">{value}</p>
            <p className="mt-1.5 flex items-center gap-1 text-[13px] font-medium text-white/60">{label}{info ?? null}</p>
        </div>
    );
}
