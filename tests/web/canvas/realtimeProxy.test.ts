import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer, get } from "node:http";
import type { Socket, AddressInfo } from "node:net";
import test from "node:test";
import { createServer as createViteServer } from "vite";
import { configureRealtimeProxy } from "../../../scripts/realtimeProxy.ts";

const host = "127.0.0.1";
const port = (server: ReturnType<typeof createServer>) =>
  (server.address() as AddressInfo).port;

for (const scenario of ["upgrade", "reject", "disconnect", "server-close"]) {
  test(`realtime proxy: ${scenario}`, { timeout: 6000 }, async (t) => {
    const upstream = createServer();
    const frontend = createServer();
    const sockets = new Set<Socket>();
    for (const server of [upstream, frontend]) {
      server.on("connection", (socket) => {
        sockets.add(socket);
        socket.once("close", () => sockets.delete(socket));
      });
    }
    t.after(() => {
      for (const socket of sockets) socket.destroy();
      frontend.close();
      upstream.close();
    });
    upstream.listen(0, host);
    await once(upstream, "listening");
    const vite = await createViteServer({
      configFile: false,
      envFile: false,
      logLevel: "silent",
      optimizeDeps: { noDiscovery: true },
      server: {
        middlewareMode: { server: frontend },
        watch: null,
        hmr: false,
        proxy: {
          "/test": {
            target: `ws://${host}:${port(upstream)}`,
            ws: true,
            configure: configureRealtimeProxy,
          },
        },
      },
    });
    t.after(() => vite.close());
    frontend.listen(0, host);
    await once(frontend, "listening");
    const signal = AbortSignal.timeout(2000);
    const incoming = once(upstream, "upgrade", { signal });
    if (scenario === "reject") {
      const request = get({
        host,
        port: port(frontend),
        path: "/test",
        signal,
        agent: false,
        headers: { Connection: "Upgrade", Upgrade: "websocket" },
      });
      const response = once(request, "response", { signal });
      const [, socket] = await incoming;
      const upstreamClosed = once(socket, "close", { signal });
      socket.end(
        "HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
      );
      const [res] = await response;
      res.resume();
      assert.equal(res.statusCode, 401);
      await upstreamClosed;
      return;
    }
    const client = new WebSocket(`ws://${host}:${port(frontend)}/test`);
    const closed = new Promise<number>((resolve) => {
      client.onclose = (e) => resolve(e.code);
    });
    const [req, socket] = await incoming;
    const upstreamClosed = once(socket, "close", { signal });
    socket.on("end", () => socket.end());
    if (scenario === "disconnect") {
      client.close();
      await upstreamClosed;
      return;
    }
    const accept = createHash("sha1")
      .update(
        req.headers["sec-websocket-key"] +
          "258EAFA5-E914-47DA-95CA-C5AB0DC85B11",
      )
      .digest("base64");
    const opened = once(client, "open", { signal });
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    await opened;
    const closeFrame = Buffer.from([0x88, 2, 3, 232]);
    if (scenario === "server-close") socket.write(closeFrame);
    else client.close(1000);
    const [frame] = await once(socket, "data", { signal });
    assert.equal(frame[0], 0x88);
    socket.end(scenario === "upgrade" ? closeFrame : undefined);
    assert.equal(await closed, 1000);
    await upstreamClosed;
  });
}
