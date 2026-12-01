/**
 * The WebSocket transport of `ark-control` (RFC 6455, no dependency; ported from v1's `ark-live/ws.ts`), and the door
 * every socket comes through (docs/ark/player-control-contract.md §6.5):
 *
 * - `Gate`: an upgrade from a foreign `Origin` is refused with HTTP 403 before any socket opens; past 300 sockets in
 *   all, or 12 from one address (counted only once nginx restores the real IP from `CF-Connecting-IP`, `X-Real-IP`),
 *   the socket is opened and closed at once with 4003 (full), so the page can tell "full" from "down".
 * - `WsConnection`: frames in (masked, at most `MAX_MESSAGE_BYTES`, fragmented or not, UTF-8 checked), frames out
 *   (unmasked), ping, pong and close; a per-socket frame bucket (frames past it are dropped, and a socket that keeps
 *   flooding is closed 1008); the time of its last frame, for the 150 s silence drop; its unsent bytes, for backpressure.
 *
 * This file and `server.mts` are the Node-specific parts of the server: the room core in `src/ark-control/` runs anywhere.
 * Nothing here logs a URL, a header or a payload (a ticket must never reach a log, rule book §12.3).
 */

import {createHash} from "node:crypto";
import type {IncomingMessage} from "node:http";
import type {Duplex} from "node:stream";

const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
/** The largest message a client may send (a pose is 21 B; the biggest text, a control frame with its ticket, ~400 B). */
export const MAX_MESSAGE_BYTES = 4096;
/** Past this much unsent data a slow viewer's snapshots are skipped (it gets the next one instead). */
export const BACKPRESSURE_BYTES = 256 * 1024;
/** Past this much unsent data the socket is closed (1008): it is not reading at all. */
export const STALLED_BYTES = 1024 * 1024;
/** Sockets silent this long are dropped (contract §6.5; the page pings every 10 s). */
export const IDLE_MS = 150_000;
/** The frame bucket: this many frames at once, refilled at this many a second (a controller sends ~11: poses and pings). */
export const FRAME_BURST = 60;
export const FRAME_RATE = 30;
/** A socket that has this many frames dropped within `FLOOD_WINDOW_MS` is closed 1008. */
export const FLOOD_DROPS = 120;
export const FLOOD_WINDOW_MS = 10_000;
/** After our close frame and FIN, the peer has this long to close its side before the socket is destroyed. */
export const CLOSE_LINGER_MS = 1_500;

export type WsHandlers = {
    onText: (text: string) => void;
    onBinary: (data: Uint8Array) => void;
    onClose: (code: number) => void;
};

export type WsOptions = {
    now?: () => number;
    /** Every frame written: its payload's bytes (the byte meter adds the framing it prices, `FRAME_OVERHEAD_BYTES`). */
    onSent?: (payloadBytes: number) => void;
};

const utf8 = new TextDecoder("utf-8", {fatal: true});

export class WsConnection {
    private buffer: Buffer = Buffer.alloc(0);
    private fragments: Buffer[] = [];
    private fragmentBytes = 0;
    private fragmentOpcode = 0;
    private closed = false;
    private tokens = FRAME_BURST;
    private tokensAt: number;
    private drops: number[] = [];
    /** When the last frame came in (ms). */
    lastHeard: number;
    /** Frames dropped by the bucket, all told. */
    dropped = 0;
    closeCode: number | null = null;
    handlers: WsHandlers | null = null;
    private readonly now: () => number;

    constructor(private readonly socket: Duplex, private readonly options: WsOptions = {}) {
        this.now = options.now ?? Date.now;
        this.lastHeard = this.now();
        this.tokensAt = this.lastHeard;
        socket.on("data", (chunk: Buffer) => this.onData(chunk));
        socket.on("close", () => this.finish(1006));
        socket.on("error", () => this.finish(1006));
    }

    /** Unsent bytes waiting in the socket (the caller skips snapshots past `BACKPRESSURE_BYTES`). */
    pending(): number {
        return (this.socket as unknown as {writableLength?: number}).writableLength ?? 0;
    }

    isOpen(): boolean {
        return !this.closed;
    }

    /** Milliseconds since the socket last sent anything. */
    silentFor(now = this.now()): number {
        return now - this.lastHeard;
    }

    sendText(text: string): void {
        this.write(1, Buffer.from(text, "utf8"));
    }

    sendBinary(data: ArrayBuffer | Uint8Array): void {
        this.write(2, Buffer.from(data instanceof ArrayBuffer ? new Uint8Array(data) : data));
    }

    /**
     * Close cleanly (RFC 6455 §7.1): the close frame, then our FIN (`end`), so both reach the peer; the connection counts
     * as closed from now (`onClose`). The socket itself is destroyed when the peer closes its side, or after
     * `CLOSE_LINGER_MS` (an unref'd timer, so it never holds the process). An error or the peer's own hang-up still
     * destroys at once (`finish`).
     */
    close(code = 1000, reason = ""): void {
        if (this.closed) return;
        const text = Buffer.from(reason.slice(0, 120), "utf8");
        const body = Buffer.alloc(2 + text.length);
        body.writeUInt16BE(code, 0);
        text.copy(body, 2);
        this.write(8, body);
        this.socket.end();
        this.finish(code, false);
        const linger = setTimeout(() => this.socket.destroy(), CLOSE_LINGER_MS);
        (linger as {unref?: () => void}).unref?.();
        const done = () => {
            clearTimeout(linger);
            this.socket.destroy();
        };
        this.socket.once("end", done);
        this.socket.once("close", () => clearTimeout(linger));
    }

    private finish(code: number, destroy = true): void {
        if (this.closed) return;
        this.closed = true;
        this.closeCode = code;
        this.handlers?.onClose(code);
        if (destroy) this.socket.destroy();
    }

    private write(opcode: number, payload: Buffer): void {
        if (this.closed) return;
        const len = payload.length;
        let header: Buffer;
        if (len < 126) {
            header = Buffer.from([0x80 | opcode, len]);
        } else if (len < 65536) {
            header = Buffer.alloc(4);
            header[0] = 0x80 | opcode;
            header[1] = 126;
            header.writeUInt16BE(len, 2);
        } else {
            header = Buffer.alloc(10);
            header[0] = 0x80 | opcode;
            header[1] = 127;
            header.writeUInt32BE(Math.floor(len / 0x100000000), 2);
            header.writeUInt32BE(len >>> 0, 6);
        }
        this.socket.write(Buffer.concat([header, payload]));
        this.options.onSent?.(len);
        if (opcode !== 8 && this.pending() > STALLED_BYTES) this.close(1008, "stalled");
    }

    /** One token from the frame bucket; none left, the frame is dropped (and a flood closes the socket). */
    private take(now: number): boolean {
        this.tokens = Math.min(FRAME_BURST, this.tokens + ((now - this.tokensAt) / 1000) * FRAME_RATE);
        this.tokensAt = now;
        if (this.tokens >= 1) {
            this.tokens -= 1;
            return true;
        }
        this.dropped++;
        this.drops.push(now);
        while (this.drops.length && now - this.drops[0] > FLOOD_WINDOW_MS) this.drops.shift();
        if (this.drops.length >= FLOOD_DROPS) this.close(1008, "rate");
        return false;
    }

    private onData(chunk: Buffer): void {
        if (this.closed) return;
        this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
        for (;;) {
            if (this.buffer.length < 2) return;
            const b0 = this.buffer[0];
            const b1 = this.buffer[1];
            const fin = (b0 & 0x80) !== 0;
            const opcode = b0 & 0x0f;
            const masked = (b1 & 0x80) !== 0;
            let len = b1 & 0x7f;
            let offset = 2;
            // No extension was agreed: the reserved bits must be clear (RFC 6455 §5.2).
            if (b0 & 0x70) return this.close(1002, "reserved bits");
            if (len === 126) {
                if (this.buffer.length < 4) return;
                len = this.buffer.readUInt16BE(2);
                offset = 4;
            } else if (len === 127) {
                if (this.buffer.length < 10) return;
                const high = this.buffer.readUInt32BE(2);
                const low = this.buffer.readUInt32BE(6);
                if (high !== 0 || low > MAX_MESSAGE_BYTES) return this.close(1009, "too big");
                len = low;
                offset = 10;
            }
            // Clients must mask (§5.1); anything over the cap is refused before it is buffered.
            if (!masked) return this.close(1002, "unmasked");
            if (len > MAX_MESSAGE_BYTES) return this.close(1009, "too big");
            if (opcode >= 8 && (!fin || len > 125)) return this.close(1002, "control frame");
            if (this.buffer.length < offset + 4 + len) return;
            const mask = this.buffer.subarray(offset, offset + 4);
            const payload = Buffer.alloc(len);
            for (let i = 0; i < len; i++) payload[i] = this.buffer[offset + 4 + i] ^ mask[i & 3];
            this.buffer = this.buffer.subarray(offset + 4 + len);
            const now = this.now();
            this.lastHeard = now;
            if (this.take(now)) this.onFrame(fin, opcode, payload);
            if (this.closed) return;
        }
    }

    private onFrame(fin: boolean, opcode: number, payload: Buffer): void {
        switch (opcode) {
            case 0: {
                if (!this.fragmentOpcode) return this.close(1002, "continuation");
                this.fragments.push(payload);
                this.fragmentBytes += payload.length;
                if (this.fragmentBytes > MAX_MESSAGE_BYTES) return this.close(1009, "too big");
                if (fin) {
                    const whole = Buffer.concat(this.fragments);
                    const op = this.fragmentOpcode;
                    this.fragments = [];
                    this.fragmentBytes = 0;
                    this.fragmentOpcode = 0;
                    this.deliver(op, whole);
                }
                return;
            }
            case 1:
            case 2:
                if (this.fragmentOpcode) return this.close(1002, "interleaved");
                if (!fin) {
                    this.fragmentOpcode = opcode;
                    this.fragments = [payload];
                    this.fragmentBytes = payload.length;
                    return;
                }
                this.deliver(opcode, payload);
                return;
            case 8:
                this.close(payload.length >= 2 ? payload.readUInt16BE(0) : 1000);
                return;
            case 9:
                this.write(10, payload);
                return;
            case 10:
                return;
            default:
                this.close(1002, "opcode");
        }
    }

    private deliver(opcode: number, payload: Buffer): void {
        if (!this.handlers) return;
        if (opcode === 1) {
            let text: string;
            try {
                text = utf8.decode(payload);
            } catch {
                return this.close(1007, "utf-8");
            }
            this.handlers.onText(text);
        } else this.handlers.onBinary(new Uint8Array(payload.buffer, payload.byteOffset, payload.byteLength));
    }
}

/** The handshake's 101 answer (also counted by the byte meter). */
export function handshake(key: string): string {
    const accept = createHash("sha1").update(key + GUID).digest("base64");
    return ["HTTP/1.1 101 Switching Protocols", "Upgrade: websocket", "Connection: Upgrade", `Sec-WebSocket-Accept: ${accept}`, "", ""].join("\r\n");
}

/** Refuse an upgrade with a bare HTTP status (no body worth logging). */
export function refuseUpgrade(socket: Duplex, status: 400 | 403 | 404 | 503, text: string): void {
    socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    socket.destroy();
}

/** Answer an HTTP upgrade with the WebSocket handshake; null (and the socket refused 400) when it isn't a valid one. */
export function acceptUpgrade(req: IncomingMessage, socket: Duplex, options: WsOptions = {}): WsConnection | null {
    const key = req.headers["sec-websocket-key"];
    const version = req.headers["sec-websocket-version"];
    if (typeof key !== "string" || !/^[A-Za-z0-9+/]{22}==$/.test(key) || version !== "13" || String(req.headers.upgrade ?? "").toLowerCase() !== "websocket") {
        refuseUpgrade(socket, 400, "Bad Request");
        return null;
    }
    const answer = handshake(key);
    socket.write(answer);
    options.onSent?.(answer.length);
    (socket as unknown as {setNoDelay?: (on: boolean) => void}).setNoDelay?.(true);
    return new WsConnection(socket, options);
}

// MARK: The door

export type GateOptions = {
    /** Allowed `Origin` values, exactly (scheme, host and port; no trailing slash). */
    origins: string[];
    /** Development only: an upgrade with no `Origin` (a bot, curl) is let in. */
    allowNoOrigin: boolean;
    /** Sockets in all (contract §6.5: 300). */
    maxSockets: number;
    /** Sockets from one address; 0 is off (until nginx restores the real IP, everyone is nginx's 127.0.0.1). */
    perAddress: number;
};

export type GateVerdict = {ok: true; address: string} | {ok: false; status: 403; reason: "origin"} | {ok: false; close: 4003; reason: "full" | "address"; address: string};

/** nginx's `X-Real-IP` (the visitor's address, restored from `CF-Connecting-IP`), or null when it has none that fits. */
export function realIpOf(req: IncomingMessage): string | null {
    const real = req.headers["x-real-ip"];
    const value = typeof real === "string" ? real.trim() : "";
    return value.length > 0 && value.length <= 64 ? value : null;
}

/** The address a socket counts against: nginx's `X-Real-IP` when it is trusted, else the peer's. */
export function addressOf(req: IncomingMessage, trustRealIp: boolean): string {
    const real = trustRealIp ? realIpOf(req) : null;
    return real ?? req.socket?.remoteAddress ?? "unknown";
}

export class Gate {
    private readonly byAddress = new Map<string, number>();
    private open = 0;
    private readonly origins: Set<string>;

    constructor(private readonly o: GateOptions) {
        this.origins = new Set(o.origins.map((s) => s.trim().replace(/\/+$/, "").toLowerCase()).filter(Boolean));
    }

    /** Whether an upgrade's Origin may come in (the allow-list; no Origin only in development). */
    originAllowed(origin: string | undefined): boolean {
        if (origin === undefined || origin === "") return this.o.allowNoOrigin;
        return this.origins.has(origin.trim().toLowerCase());
    }

    /** Whether this upgrade may come in. An admitted socket counts until `leave` (call it exactly once). */
    admit(origin: string | undefined, address: string): GateVerdict {
        if (!this.originAllowed(origin)) return {ok: false, status: 403, reason: "origin"};
        if (this.open >= this.o.maxSockets) return {ok: false, close: 4003, reason: "full", address};
        const mine = this.byAddress.get(address) ?? 0;
        if (this.o.perAddress > 0 && mine >= this.o.perAddress) return {ok: false, close: 4003, reason: "address", address};
        this.open++;
        this.byAddress.set(address, mine + 1);
        return {ok: true, address};
    }

    leave(address: string): void {
        this.open = Math.max(0, this.open - 1);
        const mine = (this.byAddress.get(address) ?? 1) - 1;
        if (mine > 0) this.byAddress.set(address, mine);
        else this.byAddress.delete(address);
    }

    count(): number {
        return this.open;
    }

    capacity(): number {
        return this.o.maxSockets;
    }

    addresses(): number {
        return this.byAddress.size;
    }
}
