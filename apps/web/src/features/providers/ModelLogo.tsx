import { CanvasIcon } from "../canvas/CanvasIcon";
import { modelBrand } from "./modelBrands";
import "./model-logo.css";

export function ModelLogo({
  modelId = "",
  organization,
}: {
  modelId?: string;
  organization?: string;
}) {
  const brand = modelBrand(modelId, organization);
  if (!brand)
    return (
      <span className="cw-model-logo" aria-hidden="true">
        <CanvasIcon name="model" size={16} />
      </span>
    );
  return (
    <span
      className="cw-model-logo"
      aria-hidden="true"
      title={brand.name}
      data-badge={brand.badge}
    />
  );
}
