import catalog from "../providers/modelBrands.json";
import type { AgentRuntime } from "../../backend/chat";
import { ModelLogo } from "../providers/ModelLogo";

export function HarnessLogo({
  harness,
}: {
  harness: Exclude<AgentRuntime, "default">;
}) {
  return <ModelLogo organization={catalog.harnesses[harness]} />;
}
