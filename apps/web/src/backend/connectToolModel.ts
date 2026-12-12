import { json, request } from "./api.ts";

type ToolModelConnection = {
  capability: string;
  modelId: string;
} & (
  | { configId: string; url?: never; apiKey?: never }
  | { url: string; apiKey: string; configId?: never }
);

export async function connectToolModel(input: ToolModelConnection): Promise<void> {
  await request("/model-configs/connect-tool", json("POST", input));
}
