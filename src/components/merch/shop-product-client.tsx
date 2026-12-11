"use client";

import {useEffect, useMemo, useState, type ReactNode} from "react";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";
import {formatMoney, ownPriceMinor, SHOP_COLOR_HEX, type ShopColor, type ShopProduct} from "@/lib/merch/shop";
import {MerchNotifyForm, type NotifyWords} from "@/components/merch/merch-notify-form";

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

const LIME = "#B6F23C";
const FIELD = "w-full rounded-none border-0 border-b border-white/15 bg-transparent px-0 py-2.5 text-[15px] text-white placeholder-white/35 outline-none focus:border-[#B6F23C]";

/**
 * Product page body: big mockup (edge to edge on phones), colour swatches, size picker, price and Buy.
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
        <div className="grid border-b border-white/10 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <div className="relative aspect-square bg-[#E8E9E4] md:border-r md:border-white/10">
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

            <div className="flex flex-col">
                <div className="px-[18px] py-6 md:px-8 md:py-8">{header}</div>
                {lesson}

                <div className="border-t border-white/10 px-[18px] py-5 md:px-8">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/45">
                        {words.color} · <span className="text-white/80">{words.colorNames[color]}</span>
                    </p>
                    <div className="mt-3 flex gap-3">
                        {colors.map((c) => (
                            <button
                                key={c}
                                type="button"
                                aria-label={words.colorNames[c]}
                                aria-pressed={c === color}
                                onClick={() => setColor(c)}
                                className={`h-10 w-10 rounded-full border transition ${c === color ? "border-transparent ring-2 ring-[#B6F23C] ring-offset-2 ring-offset-[#0B0D0C]" : "border-white/25"}`}
                                style={{backgroundColor: SHOP_COLOR_HEX[c]}}
                            />
                        ))}
                    </div>
                </div>

                <div className="border-t border-white/10 px-[18px] py-5 md:px-8">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/45">{words.size}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                        {product.sizes.map((s) => (
                            <button
                                key={s}
                                type="button"
                                aria-pressed={s === size}
                                onClick={() => setSize(s)}
                                className={`min-w-[52px] rounded-full border px-4 py-2 text-sm font-bold transition ${s === size ? "border-transparent text-[#0C2A16]" : "border-white/20 text-white/80 hover:border-white/50"}`}
                                style={s === size ? {backgroundColor: LIME} : undefined}
                            >
                                {s}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="border-t border-white/10 bg-[#111312] px-[18px] py-6 md:px-8">
                    <div className="flex items-end justify-between gap-4">
                        <div>
                            {own.is ? <p className="text-[11px] font-bold uppercase tracking-[0.18em]" style={{color: LIME}}>{words.yourPrice}</p> : null}
                            <p className="font-display text-4xl font-bold italic">
                                {money(price)}
                                {own.is && price !== unit ? <span className="ml-3 text-xl text-white/40 line-through">{money(unit)}</span> : null}
                            </p>
                            <p className="mt-1 text-xs text-white/50">{words.shippingFlat}</p>
                        </div>
                        {product.orders_enabled && !checkout ? (
                            <button type="button" onClick={() => setCheckout(true)} className="rounded-full px-8 py-3.5 text-base font-extrabold text-[#0C2A16]" style={{backgroundColor: LIME}}>
                                {words.buy}
                            </button>
                        ) : null}
                    </div>
                    {own.is ? <p className="mt-3 text-xs leading-5 text-white/55">{words.ownNote}</p> : null}
                    {product.orders_enabled ? null : (
                        <div className="mt-6 border-t border-white/10 pt-5">
                            <p className="mb-3 font-display text-2xl font-bold italic" style={{color: LIME}}>{words.comingSoonTitle}</p>
                            <MerchNotifyForm
                                words={words.notify}
                                locale={locale}
                                captureId={product.capture_id}
                                color={color}
                                size={size}
                                choice={words.notifyChoice.replace("{choice}", `${words.colorNames[color]} · ${size}`)}
                            />
                        </div>
                    )}
                </div>

                {product.orders_enabled && checkout ? (
                    <form
                        className="border-t border-white/10 px-[18px] py-6 md:px-8"
                        onSubmit={(event) => {
                            event.preventDefault();
                            void submit(event.currentTarget);
                        }}
                    >
                        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/45">{words.shipTo}</p>
                        <div className="mt-2 grid gap-x-6 sm:grid-cols-2">
                            <input name="full_name" required minLength={2} maxLength={120} autoComplete="name" placeholder={words.fullName} className={`${FIELD} sm:col-span-2`} />
                            <input name="line1" required minLength={2} maxLength={200} autoComplete="address-line1" placeholder={words.line1} className={`${FIELD} sm:col-span-2`} />
                            <input name="line2" maxLength={200} autoComplete="address-line2" placeholder={words.line2} className={`${FIELD} sm:col-span-2`} />
                            <input name="city" required maxLength={120} autoComplete="address-level2" placeholder={words.city} className={FIELD} />
                            <input name="region" maxLength={120} autoComplete="address-level1" placeholder={words.region} className={FIELD} />
                            <input name="postcode" maxLength={20} autoComplete="postal-code" placeholder={words.postcode} className={FIELD} />
                            <select name="country_code" required defaultValue="" autoComplete="country" className={`${FIELD} [&>option]:text-black`}>
                                <option value="" disabled>{words.country}</option>
                                {countryNames.map((c) => (
                                    <option key={c.code} value={c.code}>{c.name}</option>
                                ))}
                            </select>
                            <input name="phone" required minLength={5} maxLength={40} type="tel" autoComplete="tel" placeholder={words.phone} className={FIELD} />
                            <input name="email" required type="email" autoComplete="email" placeholder={words.email} className={FIELD} />
                        </div>
                        <dl className="mt-5 space-y-1 text-sm text-white/70">
                            <div className="flex justify-between"><dt>{words.subtotal}</dt><dd>{money(unit)}</dd></div>
                            {own.is && unit !== price ? <div className="flex justify-between"><dt>{words.discount}</dt><dd>−{money(unit - price)}</dd></div> : null}
                            <div className="flex justify-between"><dt>{words.shipping}</dt><dd>{money(product.shipping_flat_minor)}</dd></div>
                            <div className="flex justify-between pt-1 text-base font-bold text-white"><dt>{words.total}</dt><dd>{money(total)}</dd></div>
                        </dl>
                        {error ? <p className="mt-3 text-sm text-red-300">{error}</p> : null}
                        <button type="submit" disabled={busy} className="mt-5 w-full rounded-full py-3.5 text-base font-extrabold text-[#0C2A16] disabled:opacity-60" style={{backgroundColor: LIME}}>
                            {busy ? words.paying : words.pay.replace("{price}", money(total))}
                        </button>
                    </form>
                ) : null}

                {footer}
            </div>
        </div>
    );
}
