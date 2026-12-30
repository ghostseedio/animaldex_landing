"use client";

import {useEffect, useMemo, useState, type InputHTMLAttributes, type ReactNode} from "react";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";
import {formatMoney, ownPriceMinor, SHOP_COLOR_HEX, type ShopColor, type ShopProduct} from "@/lib/merch/shop";
import {MerchNotifyForm, type NotifyWords} from "@/components/merch/merch-notify-form";
import Radio from "@/components/ui/radio";

type Words = {
    color: string;
    colorNames: Record<ShopColor, string>;
    size: string;
    buy: string;
    comingSoonTitle: string;
    /** "We'll note: {choice}" with {choice} left in. */
    notifyChoice: string;
    notify: NotifyWords;
    yourPrice: string;
    ownNote: string;
    shippingFlat: string;
    shipTo: string;
    fullName: string;
    line1: string;
    line2: string;
    city: string;
    region: string;
    postcode: string;
    country: string;
    phone: string;
    email: string;
    pay: string;
    paying: string;
    orderError: string;
    total: string;
    subtotal: string;
    discount: string;
    shipping: string;
};

/** Colours and sizes: the browser's own radio buttons, drawn as chips. */
const choicesLook = "mt-3 flex flex-wrap gap-2 [&_input]:sr-only [&_label]:cursor-pointer [&_label:has(:checked)]:bg-primary-400 [&_label:has(:checked)]:text-canvas-950 [&_label:has(:focus-visible)]:outline [&_label:has(:focus-visible)]:outline-2 [&_label:has(:focus-visible)]:outline-offset-2 [&_label:has(:focus-visible)]:outline-primary-200";

/** One line of the address: its name, then the field. */
function Line({label, wide = false, ...input}: {label: string; wide?: boolean} & InputHTMLAttributes<HTMLInputElement>) {
    return (
        <label className={wide ? "sm:col-span-2" : undefined}>
            <span className="label-sm">{label}</span>
            <input className="field mt-1" {...input} />
        </label>
    );
}

/**
 * Product page body: big mockup, colours, sizes, price and Buy.
 * While merch_orders is off there is no Buy: the "Notify me" email form takes its place and sends the chosen colour
 * and size along (the shop opens as "Coming soon — join the list"). When orders are on, Buy opens the shipping form
 * (self-fulfilment: the owner posts the shirts) and sends the buyer to the payment page from POST /api/shop/checkout.
 */
export function ShopProductClient({locale, product, colors, mockups, words, header, lesson, footer}: {
    locale: string;
    product: ShopProduct;
    colors: ShopColor[];
    mockups: Record<string, string>;
    words: Words;
    header: ReactNode;
    lesson: ReactNode;
    footer: ReactNode;
}) {
    const [color, setColor] = useState<ShopColor>(colors[0] ?? "black");
    const [size, setSize] = useState<string>(product.sizes.includes("M") ? "M" : product.sizes[0] ?? "M");
    const [checkout, setCheckout] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // The page is cached for everyone; a signed-in owner's own price comes from the browser.
    const [own, setOwn] = useState({is: product.is_own, bps: product.own_discount_bps});
    const captureId = product.capture_id;
    useEffect(() => {
        const supabase = createSupabaseBrowserClient();
        if (!supabase) return;
        let alive = true;
        supabase.auth.getSession().then(async ({data}) => {
            if (!alive || !data.session) return;
            const {data: mine} = await supabase.rpc("merch_product_v1", {p_capture_id: captureId});
            const value = mine as Partial<ShopProduct> | null;
            if (alive && value?.is_own) setOwn({is: true, bps: value.own_discount_bps ?? 0});
        }).catch(() => undefined);
        return () => {
            alive = false;
        };
    }, [captureId]);

    const unit = product.price_minor[color] ?? 0;
    const price = own.is ? ownPriceMinor(unit, own.bps) : unit;
    const total = price + product.shipping_flat_minor;
    const money = (minor: number) => formatMoney(minor, product.currency_code, locale);
    const countryNames = useMemo(() => {
        let names: Intl.DisplayNames | null = null;
        try {
            names = new Intl.DisplayNames([locale], {type: "region"});
        } catch {
            names = null;
        }
        return product.ship_countries
            .map((code) => ({code, name: names?.of(code) ?? code}))
            .sort((a, b) => a.name.localeCompare(b.name));
    }, [locale, product.ship_countries]);

    const submit = async (form: HTMLFormElement) => {
        setBusy(true);
        setError(null);
        const data = new FormData(form);
        const shipping = Object.fromEntries(["full_name", "line1", "line2", "city", "region", "postcode", "country_code", "phone", "email"].map((k) => [k, String(data.get(k) ?? "")]));
        try {
            const res = await fetch("/api/shop/checkout", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({captureId: product.capture_id, color, size, quantity: 1, shipping, locale})
            });
            const body = (await res.json().catch(() => ({}))) as {url?: string};
            if (!res.ok || !body.url) throw new Error("checkout_failed");
            window.location.assign(body.url);
        } catch {
            setError(words.orderError);
            setBusy(false);
        }
    };

    return (
        <div className="grid grid-cols-1 items-start gap-8 md:grid-cols-2 md:gap-12">
            <div className="relative aspect-square overflow-hidden rounded-control bg-[#E8E9E4] md:sticky md:top-24">
                {colors.map((c) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                        key={c}
                        src={mockups[c]}
                        alt={`${product.species_name} tee, ${words.colorNames[c]}`}
                        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${c === color ? "opacity-100" : "opacity-0"}`}
                    />
                ))}
            </div>

            <div className="flex flex-col gap-7">
                {header}
                {lesson}

                <fieldset className="min-w-0">
                    <legend className="label">{words.color}</legend>
                    <div className={choicesLook}>
                        {colors.map((c) => (
                            <label key={c} className="chip chip-link">
                                <Radio name="tee-colour" value={c} checked={c === color} onChange={() => setColor(c)} />
                                <span aria-hidden="true" className="h-4 w-4 rounded-full border border-white/40" style={{backgroundColor: SHOP_COLOR_HEX[c]}} />
                                {words.colorNames[c]}
                            </label>
                        ))}
                    </div>
                </fieldset>

                <fieldset className="min-w-0">
                    <legend className="label">{words.size}</legend>
                    <div className={choicesLook}>
                        {product.sizes.map((s) => (
                            <label key={s} className="chip chip-link min-w-[3rem] justify-center">
                                <Radio name="tee-size" value={s} checked={s === size} onChange={() => setSize(s)} />
                                {s}
                            </label>
                        ))}
                    </div>
                </fieldset>

                <div>
                    {own.is ? <p className="label mb-1">{words.yourPrice}</p> : null}
                    <p className="part-title">
                        {money(price)}
                        {own.is && price !== unit ? <s className="ml-3 text-xl text-ink-300">{money(unit)}</s> : null}
                    </p>
                    <p className="mt-1 text-base text-ink-300">{words.shippingFlat}</p>
                    {own.is ? <p className="mt-1 text-base text-ink-300">{words.ownNote}</p> : null}
                    {product.orders_enabled && !checkout ? (
                        <button type="button" onClick={() => setCheckout(true)} className="btn btn-main mt-5 w-full sm:w-auto sm:min-w-[12rem]">{words.buy}</button>
                    ) : null}
                </div>

                {product.orders_enabled ? null : (
                    <section aria-labelledby="notify-title">
                        <h2 id="notify-title" className="part-title-sm mb-3">{words.comingSoonTitle}</h2>
                        <MerchNotifyForm
                            words={words.notify}
                            locale={locale}
                            captureId={product.capture_id}
                            color={color}
                            size={size}
                            choice={words.notifyChoice.replace("{choice}", `${words.colorNames[color]} · ${size}`)}
                        />
                    </section>
                )}

                {product.orders_enabled && checkout ? (
                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            void submit(event.currentTarget);
                        }}
                    >
                        <h2 className="part-title-sm">{words.shipTo}</h2>
                        <div className="mt-3 grid gap-x-4 gap-y-3 sm:grid-cols-2">
                            <Line name="full_name" label={words.fullName} wide required minLength={2} maxLength={120} autoComplete="name" />
                            <Line name="line1" label={words.line1} wide required minLength={2} maxLength={200} autoComplete="address-line1" />
                            <Line name="line2" label={words.line2} wide maxLength={200} autoComplete="address-line2" />
                            <Line name="city" label={words.city} required maxLength={120} autoComplete="address-level2" />
                            <Line name="region" label={words.region} maxLength={120} autoComplete="address-level1" />
                            <Line name="postcode" label={words.postcode} maxLength={20} autoComplete="postal-code" />
                            <label>
                                <span className="label-sm">{words.country}</span>
                                <select name="country_code" required defaultValue="" autoComplete="country" className="field mt-1">
                                    <option value="" disabled>{words.country}</option>
                                    {countryNames.map((c) => (
                                        <option key={c.code} value={c.code}>{c.name}</option>
                                    ))}
                                </select>
                            </label>
                            <Line name="phone" label={words.phone} required minLength={5} maxLength={40} type="tel" autoComplete="tel" />
                            <Line name="email" label={words.email} required type="email" autoComplete="email" />
                        </div>
                        <dl className="mt-5 text-base text-ink-200 [&>div]:flex [&>div]:justify-between [&>div]:gap-4 [&>div]:border-t [&>div]:border-white/10 [&>div]:py-2">
                            <div><dt>{words.subtotal}</dt><dd>{money(unit)}</dd></div>
                            {own.is && unit !== price ? <div><dt>{words.discount}</dt><dd>−{money(unit - price)}</dd></div> : null}
                            <div><dt>{words.shipping}</dt><dd>{money(product.shipping_flat_minor)}</dd></div>
                            <div className="font-semibold text-white"><dt>{words.total}</dt><dd>{money(total)}</dd></div>
                        </dl>
                        {error ? <p role="alert" className="mt-3 text-base text-red-300">{error}</p> : null}
                        <button type="submit" disabled={busy} className="btn btn-main mt-5 w-full">
                            {busy ? words.paying : words.pay.replace("{price}", money(total))}
                        </button>
                    </form>
                ) : null}

                {footer}
            </div>
        </div>
    );
}
