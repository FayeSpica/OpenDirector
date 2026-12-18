import type { IncomingMessage } from "node:http";
import { FishSocksAgent, SocksUnavailable } from "./fishSocks.ts";
import type { ProxyOptions } from "vite";

export const configureRealtimeProxy: NonNullable<ProxyOptions["configure"]> = (
  proxy,
) => {
  proxy.on("proxyReqWs", (request, _incoming, client, options) => {
    function detach() {
      client.off("end", abort);
      client.off("close", abort);
      client.off("error", abort);
    }

    function abort() {
      detach();
      if (options.agent instanceof FishSocksAgent)
        options.agent.cancel(request);
      request.destroy();
      client.destroy();
    }

    if (client.destroyed || client.readableEnded) return abort();
    client.once("end", abort);
    client.once("close", abort);
    client.once("error", abort);
    request.once("upgrade", detach);
    request.once("response", detach);
    request.once("close", detach);
  });
};

export function viaFishSocks(
  route: ProxyOptions,
  agent = new FishSocksAgent(),
): ProxyOptions {
  const attempts = new WeakMap<IncomingMessage, string>();
  const failures = new Map<string, string>();
  return {
    ...route,
    agent,
    bypass(req, res, options) {
      const path = req.url!;
      if (res) {
        if (req.method !== "GET") return false;
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Content-Type", "text/plain");
        res.end(failures.get(path) ?? "unknown");
        failures.delete(path);
        return path;
      }
      attempts.set(req, path);
      return route.bypass?.(req, res, options);
    },
    configure(proxy, options) {
      configureRealtimeProxy(proxy, options);
      proxy.on("proxyReqWs", (request, incoming) => {
        const path = attempts.get(incoming);
        if (!path) return;
        const remember = (code: string) => {
          if (failures.size >= 32)
            failures.delete(failures.keys().next().value!);
          failures.set(path, code);
        };
        request.once("error", (err) =>
          remember(err instanceof SocksUnavailable ? "socks" : "transport"),
        );
        request.once("response", () => remember("rejected"));
      });
    },
  };
}
