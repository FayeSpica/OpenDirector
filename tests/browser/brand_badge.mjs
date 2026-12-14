import assert from "node:assert/strict";

export async function checkBadge(locator, expected) {
  await locator.waitFor();
  const rendered = await locator.evaluate(element => {
    const style = getComputedStyle(element, "::before");
    const badge = element.getAttribute("data-badge");
    return badge && element.matches("span[aria-hidden=true]") &&
      element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
      element.clientWidth > 0 && element.clientHeight > 0 &&
      style.content === JSON.stringify(badge) && style.backgroundImage === "none"
      ? badge : null;
  });
  assert.equal(rendered, expected, String(locator));
}
