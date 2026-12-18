import {getSupabaseHeaders, getSupabaseServiceKey, getSupabaseUrl} from "@/lib/supabase-http";
import type {EnvForceDeps, EnvForceRpcResult} from "@/lib/ark-env-force-admin";

/**
 * The database side of /api/admin/ark-events/force: PostgREST with the service role. Server only (never imported by a page or the
 * Ark bundle). `fetchImpl` is injectable so the tests can watch every request.
 */

const TIMEOUT_MS = 15_000;

/** The one switch this module may ever write directly, and only to false. */
const KILL_KEY = "env_force";

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export function makeEnvForceDeps(options: {fetchImpl?: FetchLike; url?: string | null; key?: string | null} = {}): EnvForceDeps {
    const fetchImpl: FetchLike = options.fetchImpl ?? ((input, init) => fetch(input, init));
    const url = options.url === undefined ? getSupabaseUrl() : options.url;
    const key = options.key === undefined ? getSupabaseServiceKey() : options.key;

    return {
        async rpc(fn: string, args: Record<string, unknown>): Promise<EnvForceRpcResult> {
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

        // OFF only, and only env_force: a direct PATCH of the value to false. There is no ON twin of this (ON is the database function
        // or nothing).
        async killFallback() {
            if (!url || !key) return {ok: false, status: 400};
            try {
                const response = await fetchImpl(`${url}/rest/v1/voyage_config?key=eq.${encodeURIComponent(KILL_KEY)}`, {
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
