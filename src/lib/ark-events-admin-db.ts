import {getSupabaseHeaders, getSupabaseServiceKey, getSupabaseUrl} from "@/lib/supabase-http";
import {type ArkEventsDeps, type EnvSwitchKey, isEnvSwitchKey, type RpcResult} from "@/lib/ark-events-admin";

/**
 * The database side of /api/admin/ark-events: PostgREST with the service role. Server only (never imported by a page or the Ark
 * bundle). `fetchImpl` is injectable so the tests can watch every request.
 */

const TIMEOUT_MS = 15_000;

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export function makeArkEventsDeps(options: {fetchImpl?: FetchLike; url?: string | null; key?: string | null; onNamedOperatorOnly?: boolean} = {}): ArkEventsDeps {
    const fetchImpl: FetchLike = options.fetchImpl ?? ((input, init) => fetch(input, init));
    const url = options.url === undefined ? getSupabaseUrl() : options.url;
    const key = options.key === undefined ? getSupabaseServiceKey() : options.key;

    return {
        onNamedOperatorOnly: options.onNamedOperatorOnly ?? process.env.ARK_EVENTS_ON_NAMED_ONLY === "1",

        async rpc(fn: string, args: Record<string, unknown>): Promise<RpcResult> {
            if (!url || !key) return {ok: false, status: 500, data: null, message: "Supabase access is not configured"};
            try {
                const response = await fetchImpl(`${url}/rest/v1/rpc/${fn}`, {
                    method: "POST",
                    headers: getSupabaseHeaders(key, {"Content-Type": "application/json", Accept: "application/json"}),
                    body: JSON.stringify(args),
                    cache: "no-store",
                    signal: AbortSignal.timeout(TIMEOUT_MS),
                });
                const text = await response.text();
                let data: unknown = null;
                try {
                    data = text ? JSON.parse(text) : null;
                } catch {
                    data = null;
                }
                const message = !response.ok && data && typeof data === "object" ? String((data as Record<string, unknown>).message ?? "") : undefined;
                return {ok: response.ok, status: response.status, data, message};
            } catch (error) {
                return {ok: false, status: 502, data: null, message: error instanceof Error ? error.message : "Request failed"};
            }
        },

        // OFF only, and only the four environment keys: a direct PATCH of the value to false. Turning anything off is always allowed
        // by the freeze guard and the audit trigger records it. There is no ON twin of this (ON is the database function or nothing).
        async killFallback(switchKey: EnvSwitchKey) {
            if (!url || !key || !isEnvSwitchKey(switchKey)) return {ok: false, status: 400};
            try {
                const response = await fetchImpl(`${url}/rest/v1/voyage_config?key=eq.${encodeURIComponent(switchKey)}`, {
                    method: "PATCH",
                    headers: getSupabaseHeaders(key, {"Content-Type": "application/json", Prefer: "return=minimal"}),
                    body: JSON.stringify({value: false}),
                    cache: "no-store",
                    signal: AbortSignal.timeout(TIMEOUT_MS),
                });
                return {ok: response.ok, status: response.status};
            } catch {
                return {ok: false, status: 502};
            }
        },
    };
}
