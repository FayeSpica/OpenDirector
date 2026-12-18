import { execFile } from "node:child_process";
import type { ClientRequest } from "node:http";
import { Agent, type RequestOptions } from "node:https";
import { connect, type Socket } from "node:net";
import { connect as connectTLS } from "node:tls";
import { promisify } from "node:util";

const run = promisify(execFile);
type Endpoint = { host: string; port: number };

export function loopbackSocks(status: string): Endpoint {
  const field = (name: string) =>
    new RegExp("^  " + name + " : ([^\\r\\n]+)$", "m").exec(status)?.[1].trim();
  const host = field("SOCKSProxy");
  const port = Number(field("SOCKSPort"));
  if (
    field("SOCKSEnable") !== "1" ||
    !host ||
    !["localhost", "127.0.0.1", "::1"].includes(host) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    field("SOCKSUser") !== undefined
  ) {
    throw new Error("Local SOCKS5 unavailable");
  }
  return { host: host === "localhost" ? "127.0.0.1" : host, port };
}

export async function systemSocks(signal: AbortSignal) {
  if (process.platform !== "darwin")
    throw new Error("Local SOCKS5 unavailable");
  const { stdout } = await run("/usr/sbin/scutil", ["--proxy"], {
    env: {},
    signal,
    timeout: 1500,
  });
  return loopbackSocks(stdout);
}

function tunnel(
  proxy: Endpoint,
  destination: string,
  signal: AbortSignal,
): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = connect({ ...proxy, signal });
    let pending = Buffer.alloc(0);
    let greeted = false;
    function cleanup() {
      socket.off("data", receive);
      socket.off("error", fail);
      socket.off("close", fail);
    }
    function fail() {
      cleanup();
      socket.destroy();
      reject(new Error("Local SOCKS5 negotiation failed"));
    }
    function receive(data: Buffer) {
      pending = Buffer.concat([pending, data]);
      if (!greeted) {
        if (pending.length < 2) return;
        if (pending.length !== 2 || pending[0] !== 5 || pending[1] !== 0)
          return fail();
        greeted = true;
        pending = Buffer.alloc(0);
        const domain = Buffer.from(destination, "ascii");
        const port = Buffer.alloc(2);
        port.writeUInt16BE(443);
        socket.write(
          Buffer.concat([
            Buffer.from([5, 1, 0, 3, domain.length]),
            domain,
            port,
          ]),
        );
        return;
      }
      if (pending.length < 5) return;
      if (pending[0] !== 5 || pending[1] !== 0 || pending[2] !== 0)
        return fail();
      const size =
        pending[3] === 1
          ? 10
          : pending[3] === 4
            ? 22
            : pending[3] === 3
              ? 7 + pending[4]
              : 0;
      if (pending.length < size) return;
      if (pending.length !== size) return fail();
      socket.pause();
      cleanup();
      resolve(socket);
    }
    socket.once("error", fail);
    socket.once("close", fail);
    socket.on("data", receive);
    socket.once("connect", () => socket.write(Buffer.from([5, 1, 0])));
  });
}

export class SocksUnavailable extends Error {}

export class FishSocksAgent extends Agent {
  protected readonly destination: string = "api.fish.audio";
  protected endpoint(signal: AbortSignal) {
    return systemSocks(signal);
  }
  protected secure(socket: Socket, servername: string): Socket {
    return connectTLS({ socket, servername, rejectUnauthorized: true });
  }
  private pending = new WeakMap<ClientRequest, AbortController>();
  cancel(request: ClientRequest) {
    this.pending.get(request)?.abort();
  }

  addRequest(request: ClientRequest, options: RequestOptions) {
    const controller = new AbortController();
    this.pending.set(request, controller);
    const timeout = setTimeout(() => controller.abort(), 8000);
    const open = async () => {
      const servername = this.destination;
      if (options.host !== servername || Number(options.port) !== 443)
        throw new Error("Unexpected upstream");
      const endpoint = await this.endpoint(controller.signal);
      const socket = await tunnel(endpoint, servername, controller.signal);
      if (request.destroyed || controller.signal.aborted) {
        socket.destroy();
        return;
      }
      const tls = this.secure(socket, servername);
      request.onSocket(tls);
    };
    open()
      .catch(() => {
        if (!request.destroyed)
          request.emit(
            "error",
            new SocksUnavailable("Fish SOCKS5 connection failed"),
          );
      })
      .finally(() => {
        clearTimeout(timeout);
        this.pending.delete(request);
      });
  }
}
