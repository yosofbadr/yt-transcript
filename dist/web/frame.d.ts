/** YouTube gave no answer the page may read. The browser does not say why. */
export declare class NoAnswerError extends Error {
}
/** Sends a POST request through the frame. Made to replace `transport.send` in ../youtube.ts. */
export declare function sendThroughFrame(url: string | URL, init: RequestInit): Promise<Response>;
