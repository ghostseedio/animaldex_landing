import type {ReactNode} from "react";

/** Where something stands ("Coming soon"). */
export function EarnStatusPill({children}: {children: ReactNode}) {
    return <span className="chip">{children}</span>;
}

export function EarnPageShell({
    children,
    schema
}: {
    children: ReactNode;
    schema?: Record<string, unknown> | Array<Record<string, unknown>>;
}) {
    return (
        <div className="page flex flex-col gap-12 md:gap-16">
            {schema ? (
                <script
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{__html: JSON.stringify(schema).replace(/</g, "\\u003c")}}
                />
            ) : null}
            {children}
        </div>
    );
}

const stepsLook = [
    "mt-6 flex max-w-[44rem] flex-col gap-5 [&>li]:flex [&>li]:gap-4",
    "[&_span]:grid [&_span]:h-8 [&_span]:w-8 [&_span]:shrink-0 [&_span]:place-items-center [&_span]:rounded-full [&_span]:bg-primary-400 [&_span]:font-bold [&_span]:text-canvas-950",
    "[&_h3]:pt-1 [&_h3]:font-sans [&_h3]:text-[1.0625rem] [&_h3]:font-semibold [&_h3]:leading-6 [&_h3]:text-white [&_p]:mt-1 [&_p]:text-base [&_p]:leading-7 [&_p]:text-ink-200"
].join(" ");

/** What happens, one thing after the other. */
export function EarnSteps({steps}: {steps: ReadonlyArray<{title: string; detail: string}>}) {
    return (
        <ol className={stepsLook}>
            {steps.map((step, index) => (
                <li key={step.title}>
                    <span>{index + 1}</span>
                    <div>
                        <h3>{step.title}</h3>
                        <p>{step.detail}</p>
                    </div>
                </li>
            ))}
        </ol>
    );
}

/** A list of things with a line or two about each, beside each other where there is room. */
export const earnPairsLook = "grid gap-x-12 gap-y-6 sm:grid-cols-2 [&_h3]:font-sans [&_h3]:text-[1.0625rem] [&_h3]:font-semibold [&_h3]:leading-6 [&_h3]:text-white [&_p]:mt-1 [&_p]:text-base [&_p]:leading-7 [&_p]:text-ink-200";
