/**
 * The takes of each animal's "Hmm", kept in the browser (IndexedDB) by animal and language, at most `CALL_HUMS_KEPT`, the oldest out.
 * Where the browser keeps nothing, the takes are asked for again on the next call.
 */
import {humsToDrop, type CallHumTakes} from "@/lib/ask-animaldex/call-prepare";

const DATABASE = "animaldex-call-hum";
const STORE = "takes";

type Record = CallHumTakes & {key: string; at: number};

function asked<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function withStore<T>(run: (store: IDBObjectStore) => Promise<T>): Promise<T | null> {
    try {
        const opening = indexedDB.open(DATABASE, 1);
        opening.onupgradeneeded = () => opening.result.createObjectStore(STORE, {keyPath: "key"});
        const database = await asked(opening);
        try {
            return await run(database.transaction(STORE, "readwrite").objectStore(STORE));
        } finally {
            database.close();
        }
    } catch {
        return null;
    }
}

export async function loadCallHum(key: string): Promise<CallHumTakes | null> {
    const record = await withStore((store) => asked(store.get(key) as IDBRequest<Record | undefined>));
    return record?.takes?.length ? {voice: record.voice, sample_rate: record.sample_rate, takes: record.takes} : null;
}

export async function keepCallHum(key: string, hum: CallHumTakes): Promise<void> {
    await withStore(async (store) => {
        await asked(store.put({key, at: Date.now(), ...hum} satisfies Record));
        // (Awaited one request at a time: the transaction stays open.)
        const kept = await asked(store.getAll() as IDBRequest<Record[]>);
        for (const old of humsToDrop(kept)) store.delete(old);
    });
}
