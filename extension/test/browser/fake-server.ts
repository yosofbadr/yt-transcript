// Serves fake-youtube.ts to Firefox in `--offline` runs. Firefox is told to use this server as its proxy, so
// every request it makes ends here and nothing reaches YouTube or anyone else.
// The server's certificate is made on the spot and signed by nobody. The test tells Firefox to accept it.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer as createProxy } from "node:http";
import { createServer as createSite } from "node:https";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import type { Duplex } from "node:stream";
import { answer } from "./fake-youtube.ts";
import type { Sent } from "./report.ts";

export async function startFakeServer(folder: string) {
  const [key, cert] = [join(folder, "key.pem"), join(folder, "cert.pem")];
  execFileSync(
    "openssl",
    ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-keyout", key, "-out", cert] //
      .concat(["-subj", "/CN=www.youtube.com", "-addext", "subjectAltName=DNS:www.youtube.com"]),
    { stdio: "ignore" },
  );

  /** The requests the extension sent, with the headers that arrived here. */
  const sent: Sent[] = [];
  const site = createSite({ key: readFileSync(key), cert: readFileSync(cert) }, (request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const url = `https://${request.headers.host}${request.url}`;
      const known = request.headers.host === "www.youtube.com";
      const fake = known ? answer(url, request.method ?? "GET", Buffer.concat(chunks).toString()) : undefined;
      if (fake && request.method === "POST")
        sent.push({ url, origin: request.headers.origin, cookie: "cookie" in request.headers, status: fake.status });
      response.writeHead(fake?.status ?? 404, { "Content-Type": fake?.contentType ?? "text/plain", ...fake?.headers });
      response.end(fake?.body ?? "");
    });
  });

  // Firefox asks the proxy to connect it to a site. Every such connection goes to the fake site above.
  const proxy = createProxy((_, response) => response.writeHead(404).end());
  const sockets = new Set<Duplex>();
  proxy.on("connect", (_, socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => {});
    socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    site.emit("connection", socket);
  });
  await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));

  return {
    port: (proxy.address() as AddressInfo).port,
    sent,
    close: () => {
      for (const socket of sockets) socket.destroy();
      proxy.closeAllConnections();
      proxy.close();
    },
  };
}
