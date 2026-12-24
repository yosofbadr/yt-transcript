// A small client for Marionette, the remote control built into Firefox. It is used and not WebDriver BiDi,
// because only Marionette can run a script with the browser's own rights, which the test needs to read the
// panel's closed shadow root and to click the toolbar button.
// A message on the wire is its length in bytes, a colon, then JSON.
import { connect } from "node:net";
import type { Socket } from "node:net";

export type Marionette = {
  /** Sends a command and gives its result. */
  send<T = unknown>(command: string, params?: object): Promise<T>;
  /**
   * Runs a script and gives what it returns. "page" runs it in the tab as the page would. "privileged" runs it in
   * the tab with the browser's rights. "browser" runs it in the browser's own window, which holds the toolbar.
   */
  run<T>(where: "page" | "privileged" | "browser", script: string): Promise<T>;
  /** Points the commands that follow, such as a click or a screenshot, at the tab. */
  toTab(): Promise<void>;
  close(): void;
};

export async function connectMarionette(port: number, timeout = 30_000): Promise<Marionette> {
  const socket = await open(port, timeout);
  const waiting = new Map<number, { resolve: (value: never) => void; reject: (error: Error) => void }>();
  let buffer = Buffer.alloc(0);
  let lastId = 0;
  let inBrowser = false;

  socket.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      const colon = buffer.indexOf(":");
      if (colon < 0) return;
      const length = Number(buffer.subarray(0, colon).toString());
      if (buffer.length < colon + 1 + length) return;
      const message: unknown = JSON.parse(buffer.subarray(colon + 1, colon + 1 + length).toString());
      buffer = buffer.subarray(colon + 1 + length);
      // The first message is Firefox saying hello. An answer is [1, id, error, result].
      if (!Array.isArray(message)) continue;
      const [, id, error, result] = message as [number, number, { error: string; message: string } | null, unknown];
      const { resolve, reject } = waiting.get(id) ?? {};
      waiting.delete(id);
      if (error) reject?.(new Error(`${error.error}: ${error.message}`));
      else resolve?.(result as never);
    }
  });
  socket.on("close", () => {
    for (const { reject } of waiting.values()) reject(new Error("Firefox closed the connection"));
  });

  const send = <T>(command: string, params: object = {}) =>
    new Promise<T>((resolve, reject) => {
      const id = ++lastId;
      waiting.set(id, { resolve, reject });
      const json = JSON.stringify([0, id, command, params]);
      socket.write(`${Buffer.byteLength(json)}:${json}`);
    });

  const point = async (toBrowser: boolean) => {
    if (toBrowser === inBrowser) return;
    inBrowser = toBrowser;
    await send("Marionette:SetContext", { value: toBrowser ? "chrome" : "content" });
  };

  return {
    send,
    toTab: () => point(false),
    async run<T>(where: "page" | "privileged" | "browser", script: string) {
      await point(where === "browser");
      const sandbox = where === "privileged" ? "system" : "default";
      const { value } = await send<{ value: T }>("WebDriver:ExecuteScript", { script, args: [], sandbox });
      return value;
    },
    close: () => socket.destroy(),
  };
}

/** Firefox takes a moment to start listening, so try until it answers. */
async function open(port: number, timeout: number): Promise<Socket> {
  const end = Date.now() + timeout;
  for (;;) {
    try {
      return await new Promise<Socket>((resolve, reject) => {
        const socket = connect(port, "127.0.0.1");
        socket.once("connect", () => resolve(socket));
        socket.once("error", reject);
      });
    } catch (error) {
      if (Date.now() > end) throw error;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
}
