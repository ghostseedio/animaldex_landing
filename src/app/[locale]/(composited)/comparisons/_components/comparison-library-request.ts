import type {ComparisonLibraryFile} from "@/lib/comparison-directory";

let request: Promise<ComparisonLibraryFile> | null = null;

/** Every published comparison, read once per visit. A read that failed is tried again the next time it is needed. */
export function requestComparisonLibrary(): Promise<ComparisonLibraryFile> {
    if (!request) {
        request = fetch("/api/comparisons/library").then((response) => {
            if (!response.ok) throw new Error(`Comparison library: ${response.status}`);
            return response.json() as Promise<ComparisonLibraryFile>;
        });
        request.catch(() => {
            request = null;
        });
    }
    return request;
}

/** Starts the read when a pointer or the keyboard reaches a control, so the answer is usually there by the tap. */
export function warmComparisonLibrary() {
    void requestComparisonLibrary().catch(() => undefined);
}
