import {spawnSync} from "node:child_process";
import path from "node:path";

/**
 * A small stand-in for Cloudflare's cache, for tests only. It obeys the real rules (`scripts/edge-cache.sh rules`) and
 * nothing else: like Cloudflare it ignores `Vary`, so whatever the rules forget to keep apart gets mixed up here too.
 */

type Rule = {
    ref: string;
    expression: string;
    action_parameters: {
        cache: boolean;
        edge_ttl: {mode: string; status_code_ttl: Array<{status_code_range: {from: number; to: number}; value: number}>};
        browser_ttl: {mode: string};
        cache_key?: {custom_key: {query_string: {exclude: {all: boolean}}}};
    };
};
export type EdgeRequest = {method?: string; url: string; headers?: Record<string, string>};
export type EdgeAnswer = {status: number; headers: Record<string, string>; body: string};
export type Origin = (request: Required<EdgeRequest>) => Promise<EdgeAnswer>;

export function edgeCacheRules(root = process.cwd()): Rule[] {
    const run = spawnSync("bash", [path.join(root, "scripts/edge-cache.sh"), "rules"], {encoding: "utf8"});
    if (run.status !== 0) throw new Error(run.stderr || "scripts/edge-cache.sh rules failed");
    return JSON.parse(run.stdout) as Rule[];
}

type Fields = {host: string; method: string; cookie: string; path: string; query: string; headers: Record<string, string[]>};

/** Turns the small part of Cloudflare's rule language we use into a function; anything it does not know is an error. */
export function compileExpression(expression: string): (fields: Fields) => boolean {
    const field: Record<string, string> = {
        "http.host": "f.host",
        "http.request.method": "f.method",
        "http.cookie": "f.cookie",
        "http.request.uri.path": "f.path",
        "http.request.uri.query": "f.query"
    };
    const text = "\"(?:[^\"\\\\])*\"";
    const token = new RegExp([
        `any\\(http\\.request\\.headers\\["([a-z-]+)"\\]\\[\\*\\] (ne|contains) (${text})\\)`,
        `starts_with\\(([a-z.]+), (${text})\\)`,
        `([a-z.]+) (eq|contains) (${text})`,
        `([a-z.]+) in \\{((?:${text} ?)+)\\}`,
        "(and|or|not|\\(|\\))",
        "(\\s+)"
    ].join("|"), "y");
    let js = "";
    while (token.lastIndex < expression.length) {
        const at = token.lastIndex;
        const m = token.exec(expression);
        if (!m) throw new Error(`rule not understood at: ${expression.slice(at, at + 60)}`);
        const read = (name: string) => {
            if (!field[name]) throw new Error(`unknown field ${name}`);
            return field[name];
        };
        if (m[1]) js += `((f.headers[${JSON.stringify(m[1])}] || []).some((v) => ${m[2] === "ne" ? `v !== ${m[3]}` : `v.includes(${m[3]})`}))`;
        else if (m[4]) js += `(${read(m[4])}.startsWith(${m[5]}))`;
        else if (m[6]) js += m[7] === "eq" ? `(${read(m[6])} === ${m[8]})` : `(${read(m[6])}.includes(${m[8]}))`;
        else if (m[9]) js += `([${m[10].trim().split(" ").join(",")}].includes(${read(m[9])}))`;
        else if (m[11]) js += ({and: " && ", or: " || ", not: "!"} as Record<string, string>)[m[11]] ?? m[11];
    }
    return new Function("f", `return ${js};`) as (fields: Fields) => boolean;
}

export class FakeEdgeCache {
    private readonly store = new Map<string, EdgeAnswer & {until: number}>();
    private readonly rules: Array<Rule & {matches: (fields: Fields) => boolean}>;
    now = 0;

    constructor(private readonly origin: Origin, rules: Rule[] = edgeCacheRules()) {
        this.rules = rules.map((rule) => ({...rule, matches: compileExpression(rule.expression)}));
    }

    get size() {
        return this.store.size;
    }

    stored() {
        return [...this.store.entries()];
    }

    purgeTag(tag: string) {
        for (const [key, answer] of this.store) {
            if ((answer.headers["cache-tag"] ?? "").split(",").map((t) => t.trim()).includes(tag)) this.store.delete(key);
        }
    }

    /** Which rule takes this request; null when the cache stays out of it. */
    ruleFor(request: EdgeRequest) {
        const url = new URL(request.url);
        const headers = Object.fromEntries(Object.entries(request.headers ?? {}).map(([name, value]) => [name.toLowerCase(), [value]]));
        const fields: Fields = {
            host: url.host,
            method: request.method ?? "GET",
            cookie: headers.cookie?.[0] ?? "",
            path: url.pathname,
            query: url.search.slice(1),
            headers
        };
        const hits = this.rules.filter((rule) => rule.matches(fields));
        if (hits.length > 1) throw new Error(`two rules match ${request.url}`);
        return hits[0] ?? null;
    }

    async fetch(request: EdgeRequest): Promise<EdgeAnswer & {edge: "HIT" | "MISS" | "BYPASS" | "DYNAMIC"}> {
        const headers = Object.fromEntries(Object.entries(request.headers ?? {}).map(([name, value]) => [name.toLowerCase(), value]));
        const full = {method: request.method ?? "GET", url: request.url, headers};
        const rule = this.ruleFor(request);
        if (!rule) return {...await this.origin(full), edge: "DYNAMIC"};
        const url = new URL(request.url);
        const ignoreQuery = rule.action_parameters.cache_key?.custom_key.query_string.exclude.all === true;
        const key = `${url.host}${url.pathname}${ignoreQuery ? "" : url.search}`;
        const hit = this.store.get(key);
        if (hit && hit.until > this.now) return {...hit, edge: "HIT"};
        const answer = await this.origin(full);
        const seconds = this.lifetime(rule, answer);
        if (seconds <= 0) return {...answer, edge: "BYPASS"};
        this.store.set(key, {...answer, until: this.now + seconds});
        return {...answer, edge: "MISS"};
    }

    private lifetime(rule: Rule, answer: EdgeAnswer) {
        const {edge_ttl: ttl} = rule.action_parameters;
        const byStatus = ttl.status_code_ttl.find(({status_code_range: range}) => answer.status >= range.from && answer.status <= range.to);
        if (byStatus) return byStatus.value;
        const control = answer.headers["cache-control"];
        if (!control) {
            if (ttl.mode !== "bypass_by_default") throw new Error("a page without Cache-Control would be stored");
            return 0;
        }
        if (/\b(private|no-store|no-cache)\b/i.test(control) || answer.headers["set-cookie"]) return 0;
        const seconds = /\bs-maxage=(\d+)/i.exec(control) ?? /\bmax-age=(\d+)/i.exec(control);
        return seconds ? Number(seconds[1]) : 0;
    }
}
