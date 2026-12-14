import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import catalog from "./src/features/providers/modelBrands.json" with { type: "json" };
import artwork from "./artwork.json" with { type: "json" };

export function validateBrands(data: typeof catalog) {
  const { policy, logos } = data;
  if (
    policy.kind !== "original" ||
    policy.source !== "OpenDirector" ||
    policy.license !== "Apache-2.0" ||
    policy.brandLogoApproved !== false
  )
    throw new Error("Third-party marks require review before distribution");
  const organizations = new Set<string>();
  const badges = new Set<string>();
  for (const item of logos) {
    const org = item.org.trim().toLowerCase();
    if (
      Object.keys(item).sort().join() !== "badge,name,org" ||
      !org ||
      !item.name.trim() ||
      organizations.has(org) ||
      !/^[A-Z]{2}$/.test(item.badge) ||
      badges.has(item.badge)
    )
      throw new Error(`Invalid or duplicate project badge: ${item.org}`);
    organizations.add(org);
    badges.add(item.badge);
  }
  for (const [id, org] of Object.entries(data.harnesses)) {
    if (!organizations.has(org.toLowerCase()))
      throw new Error(`Unknown harness badge: ${id}`);
  }
  return organizations;
}

export function checkBrandAssets(root: string) {
  const organizations = validateBrands(catalog);
  const web = join(root, "apps/web");
  const reviewed = new Map(Object.entries(artwork));
  for (const dir of ["src", "public"]) {
    for (const file of readdirSync(join(web, dir), {
      recursive: true,
      encoding: "utf8",
    })) {
      const path = dir + "/" + file.replaceAll("\\", "/");
      if (!/\.(?:png|apng|gif|ico|jpeg|jpg|webp|avif|svgz?)$/i.test(path))
        continue;
      const digest = createHash("sha256")
        .update(readFileSync(join(web, path)))
        .digest("hex");
      if (reviewed.get(path) !== digest)
        throw new Error(`Unreviewed web artwork: ${path}`);
      reviewed.delete(path);
    }
  }
  if (reviewed.size)
    throw new Error(`Missing artwork: ${[...reviewed.keys()].join()}`);
  for (const file of ["package.json", "package-lock.json"]) {
    if (readFileSync(join(root, file), "utf8").includes("@lobehub/icons"))
      throw new Error(`Unreviewed icon dependency in ${file}`);
  }
  for (const file of [
    "apps/web/src/features/providers/ModelLogo.tsx",
    "apps/web/src/features/providers/model-logo.css",
    "apps/web/src/features/assistant/HarnessLogo.tsx",
  ]) {
    const source = readFileSync(join(root, file), "utf8");
    if (
      /<img\b|<svg\b|url\s*\(|data:image|\.(svg|png|webp|gif|jpe?g)\b/i.test(
        source,
      )
    )
      throw new Error(`Unreviewed image reference in ${file}`);
  }
  return organizations;
}
