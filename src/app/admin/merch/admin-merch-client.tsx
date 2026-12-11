"use client";

import {useCallback, useEffect, useState} from "react";
import {formatMoney, mockupUrl} from "@/lib/merch/shop";

type Shipping = {full_name: string; line1: string; line2: string | null; city: string; region: string | null; postcode: string | null; country_code: string; phone: string; email: string};
type Order = {
    id: string;
    order_number: number;
    status: string;
    color: string;
    size: string;
    quantity: number;
    currency_code: string;
    total_minor: number;
    discount_minor: number;
    is_own_purchase: boolean;
    commission_minor: number | null;
    buyer_email: string;
    carrier: string | null;
    tracking_number: string | null;
    tracking_url: string | null;
    created_at: string;
    admin_note: string | null;
    product: {capture_id: string; files: Record<string, {print_path?: string; mockup_path?: string}>} | null;
    shipping: Shipping | Shipping[] | null;
};
type Product = {id: string; capture_id: string; status: string; status_reason: string | null; face_check: string; capture_grade: number | null; photo_crop_long_edge: number | null; effective_dpi: number | null; files: Record<string, {mockup_path?: string}>};

type WaitlistSummary = {
    total: number;
    people: number;
    general: number;
    latest_at: string | null;
    by_product: {product_id: string; label: string | null; count: number; colours: Record<string, number>; sizes: Record<string, number>}[];
};

const NEXT: Record<string, string[]> = {paid: ["printing", "shipped", "refunded"], printing: ["shipped", "refunded"], shipped: ["delivered", "refunded"], delivered: ["refunded"]};

async function call<T>(body: Record<string, unknown>): Promise<T> {
    const res = await fetch("/api/admin/merch", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)});
    const json = (await res.json()) as T & {ok: boolean; error?: string};
    if (!json.ok) throw new Error(json.error ?? "failed");
    return json;
}

/** /admin/merch — self-fulfilment order list (paid → printing → shipped with tracking → delivered) and tees in review. */
export default function AdminMerchClient() {
    const [orders, setOrders] = useState<Order[]>([]);
    const [products, setProducts] = useState<Product[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [waitlist, setWaitlist] = useState<WaitlistSummary | null>(null);
    const [waitlistReady, setWaitlistReady] = useState(true);
    const [tracking, setTracking] = useState<Record<string, {carrier: string; number: string; url: string}>>({});
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

    const load = useCallback(async () => {
        try {
            setError(null);
            const [o, p] = await Promise.all([call<{orders: Order[]}>({action: "orders"}), call<{products: Product[]}>({action: "review"})]);
            setOrders(o.orders);
            setProducts(p.products);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Load failed (is migration 20270126120000 applied?)");
        }
        // The waitlist has its own migration (20270126130000), so it loads on its own.
        try {
            const w = await call<{available: boolean; summary: WaitlistSummary | null}>({action: "waitlist"});
            setWaitlistReady(w.available);
            setWaitlist(w.summary);
        } catch {
            setWaitlistReady(false);
        }
    }, []);
    const downloadWaitlist = async () => {
        try {
            const res = await fetch("/api/admin/merch", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({action: "waitlist_csv"})});
            if (!res.ok) throw new Error("CSV export failed");
            const url = URL.createObjectURL(await res.blob());
            const link = document.createElement("a");
            link.href = url;
            link.download = `merch-waitlist-${new Date().toISOString().slice(0, 10)}.csv`;
            link.click();
            URL.revokeObjectURL(url);
        } catch (e) {
            setError(e instanceof Error ? e.message : "CSV export failed");
        }
    };
    useEffect(() => {
        void load();
    }, [load]);

    const move = async (order: Order, status: string) => {
        const t = tracking[order.id];
        try {
            await call({action: "status", orderId: order.id, status, carrier: t?.carrier, trackingNumber: t?.number, trackingUrl: t?.url});
            await load();
        } catch (e) {
            setError(e instanceof Error ? e.message : "failed");
        }
    };
    const setProduct = async (id: string, productStatus: string) => {
        try {
            await call({action: "product", productId: id, productStatus});
            await load();
        } catch (e) {
            setError(e instanceof Error ? e.message : "failed");
        }
    };

    return (
        <div className="mx-auto max-w-5xl space-y-8 p-6 text-sm">
            <header className="flex items-center justify-between">
                <h1 className="text-2xl font-bold">T-shirt orders</h1>
                <button type="button" onClick={() => void load()} className="border px-3 py-1">Refresh</button>
            </header>
            {error ? <p className="bg-red-50 p-3 text-red-700">{error}</p> : null}

            <section className="border p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-lg font-bold">
                        Notify-me list{waitlist ? ` · ${waitlist.people} ${waitlist.people === 1 ? "person" : "people"} · ${waitlist.total} sign-ups` : ""}
                    </h2>
                    <button type="button" onClick={() => void downloadWaitlist()} disabled={!waitlistReady} className="border px-3 py-1 disabled:opacity-50">Download CSV</button>
                </div>
                {!waitlistReady ? (
                    <p className="mt-2 text-gray-500">Not set up yet: apply migration 20270126130000 (the form says “Try again later” until then).</p>
                ) : waitlist ? (
                    <>
                        <p className="mt-2 text-gray-700">General list from /shop: {waitlist.general}{waitlist.latest_at ? ` · latest ${new Date(waitlist.latest_at).toLocaleString()}` : ""}</p>
                        {waitlist.by_product.length > 0 ? (
                            <table className="mt-3 w-full text-left">
                                <thead className="text-xs uppercase text-gray-500"><tr><th className="py-1">Tee</th><th>Sign-ups</th><th>Colours</th><th>Sizes</th></tr></thead>
                                <tbody>
                                    {waitlist.by_product.map((p) => (
                                        <tr key={p.product_id} className="border-t align-top">
                                            <td className="py-1">{p.label ?? p.product_id}</td>
                                            <td>{p.count}</td>
                                            <td>{Object.entries(p.colours).map(([k, v]) => `${k} ${v}`).join(", ") || "—"}</td>
                                            <td>{Object.entries(p.sizes).map(([k, v]) => `${k} ${v}`).join(", ") || "—"}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        ) : <p className="mt-2 text-gray-500">No per-tee sign-ups yet.</p>}
                    </>
                ) : null}
            </section>

            <section className="space-y-3">
                {orders.length === 0 ? <p className="text-gray-500">No paid orders yet.</p> : null}
                {orders.map((o) => {
                    const ship = Array.isArray(o.shipping) ? o.shipping[0] : o.shipping;
                    const print = o.product?.files?.[o.color]?.print_path;
                    return (
                        <article key={o.id} className="border p-4">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <p className="font-semibold">#{o.order_number} · {o.status.toUpperCase()} · {o.color} {o.size} ×{o.quantity}</p>
                                <p>{formatMoney(o.total_minor, o.currency_code)}{o.is_own_purchase ? " · own purchase" : ` · commission ${formatMoney(o.commission_minor ?? 0, o.currency_code)}`}</p>
                            </div>
                            {ship ? (
                                <p className="mt-2 whitespace-pre-line text-gray-700">
                                    {[ship.full_name, ship.line1, ship.line2, [ship.city, ship.region, ship.postcode].filter(Boolean).join(", "), ship.country_code, `☎ ${ship.phone}`, ship.email].filter(Boolean).join("\n")}
                                </p>
                            ) : null}
                            <p className="mt-2 text-gray-500">
                                Capture {o.product?.capture_id} · print file: merch-print/{print ?? "—"}
                                {o.tracking_number ? ` · ${o.carrier ?? ""} ${o.tracking_number}` : ""}
                            </p>
                            {NEXT[o.status] ? (
                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                    {NEXT[o.status].includes("shipped") ? (
                                        <>
                                            <input placeholder="Carrier" className="border px-2 py-1" onChange={(e) => setTracking((t) => ({...t, [o.id]: {...(t[o.id] ?? {carrier: "", number: "", url: ""}), carrier: e.target.value}}))} />
                                            <input placeholder="Tracking number" className="border px-2 py-1" onChange={(e) => setTracking((t) => ({...t, [o.id]: {...(t[o.id] ?? {carrier: "", number: "", url: ""}), number: e.target.value}}))} />
                                            <input placeholder="Tracking URL" className="border px-2 py-1" onChange={(e) => setTracking((t) => ({...t, [o.id]: {...(t[o.id] ?? {carrier: "", number: "", url: ""}), url: e.target.value}}))} />
                                        </>
                                    ) : null}
                                    {NEXT[o.status].map((s) => (
                                        <button key={s} type="button" onClick={() => void move(o, s)} className={`px-3 py-1 font-semibold ${s === "refunded" ? "border border-red-300 text-red-700" : "bg-black text-white"}`}>
                                            Mark {s}
                                        </button>
                                    ))}
                                </div>
                            ) : null}
                        </article>
                    );
                })}
            </section>

            <section>
                <h2 className="mb-3 text-lg font-bold">Tees waiting for review / skipped</h2>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                    {products.map((p) => {
                        const src = mockupUrl(supabaseUrl, p.files?.black?.mockup_path);
                        return (
                            <div key={p.id} className="border p-2">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                {src ? <img src={src} alt="" className="aspect-square w-full object-cover" /> : <div className="aspect-square bg-gray-100" />}
                                <p className="mt-1 text-xs">{p.status} · {p.status_reason ?? ""} · grade {p.capture_grade} · {p.photo_crop_long_edge}px / {p.effective_dpi}dpi</p>
                                {p.status === "review" ? (
                                    <div className="mt-1 flex gap-1">
                                        <button type="button" onClick={() => void setProduct(p.id, "live")} className="bg-black px-2 py-1 text-xs text-white">No faces: approve</button>
                                        <button type="button" onClick={() => void setProduct(p.id, "hidden")} className="border px-2 py-1 text-xs">Hide</button>
                                    </div>
                                ) : null}
                            </div>
                        );
                    })}
                </div>
            </section>
        </div>
    );
}
