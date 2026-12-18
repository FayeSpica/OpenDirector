import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { createServer as tcp, type Socket, type AddressInfo } from "node:net";
import test from "node:test";
import { createServer as createViteServer } from "vite";
import { FishSocksAgent, loopbackSocks } from "../../../scripts/fishSocks.ts";
import { viaFishSocks } from "../../../scripts/realtimeProxy.ts";

const host = "127.0.0.1";
test("only enabled local SOCKS endpoints without user information", () => {
  const enabled =
    "  SOCKSEnable : 1\n  SOCKSProxy : localhost\n  SOCKSPort : 12345";
  assert.deepEqual(loopbackSocks(enabled), { host, port: 12345 });
  for (const status of [
    "",
    enabled.replace("localhost", "example.invalid"),
    enabled.replace("12345", "0"),
    enabled.replace("12345", "65536"),
    enabled.replace("Enable : 1", "Enable : 0"),
    enabled + "\n  SOCKSUser : test",
  ]) {
    assert.throws(() => loopbackSocks(status));
  }
});

for (const scenario of [
  "upgrade",
  "rejected",
  "auth-required",
  "refused",
  "disconnect",
  "tls-failure",
  "disabled",
]) {
  test(
    "Fish via isolated SOCKS5: " + scenario,
    { timeout: 5000 },
    async (t) => {
      const frontend = createServer(),
        proxy = tcp(),
        upstream = createServer();
      const sockets = new Set<Socket>();
      for (const server of [frontend, proxy]) {
        server.on("connection", (socket) => {
          sockets.add(socket);
          socket.on("error", () => {});
          socket.on("end", () => socket.end());
          socket.on("close", () => sockets.delete(socket));
        });
      }
      t.after(() => {
        for (const s of sockets) s.destroy();
        frontend.close();
        proxy.close();
      });
      proxy.listen(0, host);
      await once(proxy, "listening");
      let tlsStarted = false;
      class TestAgent extends FishSocksAgent {
        override readonly destination = "localhost";
        override async endpoint() {
          if (scenario === "disabled") throw new Error("disabled");
          return { host, port: (proxy.address() as AddressInfo).port };
        }
        override secure(socket: Socket, servername: string) {
          tlsStarted = true;
          if (scenario === "upgrade" || scenario === "rejected") {
            socket.resume();
            return socket;
          }
          return super.secure(socket, servername);
        }
      }
      const agent = new TestAgent();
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
            "/test": viaFishSocks(
              {
                target: "wss://localhost",
                ws: true,
                changeOrigin: true,
                rewrite: () => "/upstream",
              },
              agent,
            ),
          },
        },
      });
      t.after(() => {
        agent.destroy();
        return vite.close();
      });
      frontend.on("request", vite.middlewares);
      frontend.listen(0, host);
      await once(frontend, "listening");
      const signal = AbortSignal.timeout(2600);
      const incoming =
        scenario === "disabled"
          ? undefined
          : once(proxy, "connection", { signal });
      const path =
        host +
        ":" +
        (frontend.address() as AddressInfo).port +
        "/test/" +
        crypto.randomUUID();
      const client = new WebSocket("ws://" + path);
      const failure = async () =>
        (await fetch("http://" + path, { signal, redirect: "error" })).text();
      const closed = new Promise<number>((resolve) => {
        client.onclose = (e) => resolve(e.code);
      });
      if (!incoming) {
        assert.equal(await closed, 1006);
        assert.equal(tlsStarted, false);
        assert.equal(await failure(), "socks");
        return;
      }
      const [socket] = await incoming;
      const ended = once(socket, "close", { signal });
      const [greeting] = await once(socket, "data", { signal });
      assert.deepEqual([...greeting], [5, 1, 0]);
      if (scenario === "disconnect") {
        client.close();
      } else if (scenario === "auth-required") {
        socket.write(Buffer.from([5, 2]));
      } else {
        socket.write(Buffer.from([5]));
        socket.write(Buffer.from([0]));
        const [connect] = await once(socket, "data", { signal });
        assert.deepEqual(
          [...connect],
          [5, 1, 0, 3, 9, ...Buffer.from("localhost"), 1, 187],
        );
        const reply = Buffer.from([
          5,
          scenario === "refused" ? 5 : 0,
          0,
          1,
          127,
          0,
          0,
          1,
          0,
          80,
        ]);
        if (scenario === "rejected") {
          const upgrade = once(upstream, "upgrade", { signal });
          upstream.emit("connection", socket);
          socket.write(reply);
          await upgrade;
          socket.end(
            "HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
          );
          await ended;
          assert.equal(await closed, 1006);
          assert.equal(await failure(), "rejected");
          return;
        }
        if (scenario === "upgrade") {
          const upgrade = once(upstream, "upgrade", { signal });
          const opened = once(client, "open", { signal });
          upstream.emit("connection", socket);
          socket.write(reply);
          const [req] = await upgrade;
          assert.equal(req.url, "/upstream");
          const accept = createHash("sha1")
            .update(
              req.headers["sec-websocket-key"] +
                "258EAFA5-E914-47DA-95CA-C5AB0DC85B11",
            )
            .digest("base64");
          socket.write(
            "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " +
              accept +
              "\r\n\r\n",
          );
          await opened;
          const message = once(client, "message", { signal });
          socket.write(Buffer.from([129, 2, 79, 75]));
          assert.equal((await message)[0].data, "OK");
          client.close(1000);
          await once(socket, "data", { signal });
          socket.end(Buffer.from([136, 2, 3, 232]));
        } else if (scenario === "tls-failure") {
          socket.write(reply);
          const [hello] = await once(socket, "data", { signal });
          assert.equal(hello[0], 22);
          socket.end("not TLS");
        } else socket.write(reply);
      }
      await ended;
      assert.equal(await closed, scenario === "upgrade" ? 1000 : 1006);
      if (scenario === "refused" || scenario === "auth-required") {
        assert.equal(await failure(), "socks");
        assert.equal(await failure(), "unknown");
      }
      if (scenario === "tls-failure")
        assert.equal(await failure(), "transport");
      assert.equal(tlsStarted, ["upgrade", "tls-failure"].includes(scenario));
    },
  );
}
