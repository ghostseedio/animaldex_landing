// (Imported first by tests that load three/webgpu, which reads the browser's `self` at load: Node has none.)
(globalThis as {self?: unknown}).self ??= globalThis;
export {};
