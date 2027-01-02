import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export async function createDeliveryEvidence(parent = tmpdir()) {
  await mkdir(parent, { recursive: true });
  return mkdtemp(join(parent, "opendirector-minimax-delivery-"));
}
