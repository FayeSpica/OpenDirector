import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { launchBrowser } from "../engine.mjs";

const base = process.env.CREATION_WEB_URL ?? "http://127.0.0.1:5182";
const headers = {
  "X-OpenDirector-Request": "1",
  "Content-Type": "application/json",
};
const browser = await launchBrowser();
const evidence = process.env.OPENDIRECTOR_LOCAL_EVIDENCE;
if (evidence) await mkdir(evidence, { recursive: true });

async function waitState(id, state) {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const snapshot = await fetch(base + "/api/local-models", { headers }).then(
      (result) => result.json(),
    );
    if (snapshot.deployments.find((item) => item.id === id)?.state === state)
      return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Deployment did not reach ${state}`);
}

async function checkScrolling(page, section) {
  const region = page.locator(".cw-omni-models");
  for (const viewport of [
    { width: 998, height: 774 },
    { width: 900, height: 600 },
    { width: 560, height: 700 },
  ]) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const bounds = await region.boundingBox();
    assert.ok(bounds, `${section}: local model panel is visible`);
    const size = await region.evaluate((element) => ({
      height: element.clientHeight,
      content: element.scrollHeight,
    }));
    const host = await page.locator(".cw-settings-body").boundingBox();
    await page.mouse.move(
      bounds.x + bounds.width - 20,
      bounds.y + Math.min(bounds.height, host.height) / 2,
    );
    await page.mouse.wheel(0, 10000);
    await page.waitForFunction(
      () => {
        const panel = document.querySelector(".cw-omni-models");
        return panel.scrollHeight - panel.clientHeight - panel.scrollTop < 2;
      },
      null,
      { timeout: 3000 },
    );
    assert.ok(
      viewport.width !== 560 || size.content > size.height,
      `${section}: narrow fixture exercises overflow`,
    );
    const footer = await page
      .locator(".cw-local-storage summary")
      .boundingBox();
    const scrolled = await region.boundingBox();
    assert.ok(
      footer.y >= scrolled.y &&
        footer.y + footer.height <= scrolled.y + scrolled.height + 1,
      `${section}: bottom content is fully reachable`,
    );
    if (evidence && viewport.width === 998)
      await page.screenshot({
        path: `${evidence}/${section.replaceAll(" ", "-")}-bottom.png`,
      });
    await page.mouse.wheel(0, -10000);
    await page.waitForFunction(
      () => document.querySelector(".cw-omni-models").scrollTop === 0,
    );
  }
  await page.setViewportSize({ width: 998, height: 774 });
}

try {
  for (const locale of ["zh-CN", "en-US"]) {
    const zh = locale === "zh-CN";
    await fetch(base + "/api/local-model-test/release", {
      method: "POST",
      headers,
    });
    await fetch(base + "/api/local-model-test/release-startup", {
      method: "POST",
      headers,
    });
    const initial = await fetch(base + "/api/local-models", { headers }).then(
      (result) => result.json(),
    );
    const previous = initial.deployments.find(
      (item) => item.recipeId === "moss-image-base",
    );
    if (previous)
      assert.equal(
        (
          await fetch(base + `/api/local-models/${previous.id}`, {
            method: "DELETE",
            headers,
          })
        ).status,
        204,
      );
    const nanoResponse = await fetch(base + "/api/local-models", {
      method: "POST",
      headers,
      body: JSON.stringify({ recipeId: "moss-tts-nano" }),
    });
    assert.equal(nanoResponse.status, 202);
    const nano = await nanoResponse.json();
    await waitState(nano.id, "ready");
    assert.equal(
      (
        await fetch(base + `/api/local-models/${nano.id}/stop`, {
          method: "POST",
          headers,
        })
      ).status,
      204,
    );
    const page = await browser.newPage({
      locale,
      viewport: { width: 998, height: 774 },
    });
    page.setDefaultTimeout(15000);
    await page.addInitScript(
      ({ locale }) => {
        localStorage.setItem("opendirector.locale.v1", locale);
        localStorage.setItem("opendirector.modelSetup.v1", "dismissed");
      },
      { locale },
    );
    const projectId = crypto.randomUUID();
    const response = await fetch(
      base + `/api/creation/projects/${projectId}/commands`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          projectId,
          commandId: crypto.randomUUID(),
          type: "project.create",
          payload: { name: `Local model UI ${projectId.slice(0, 8)}` },
        }),
      },
    );
    assert.ok(response.ok, await response.text());
    await page.goto(`${base}/ai-tool/ai-canvas/${projectId}?creation=unified`);
    await page
      .getByRole("button", { name: zh ? "设置" : "Settings", exact: true })
      .first()
      .click();
    await page
      .getByRole("button", {
        name: zh ? "模型接入" : "Model connections",
        exact: true,
      })
      .first()
      .click();
    await page
      .getByRole("tab", {
        name: zh ? "本地模型" : "Local models",
        exact: true,
      })
      .first()
      .click();
    assert.equal(await page.locator(".cw-local-runtime").count(), 0);
    await page.locator(".cw-local-card").first().waitFor();
    assert.equal(await page.locator(".cw-local-card").count(), 4);
    const storage = page.locator(".cw-local-storage");
    await storage.locator("summary").click();
    await storage.getByText(zh ? "模型权重（Hugging Face 缓存）" : "Model weights (Hugging Face cache)", { exact: true }).waitFor();
    assert.deepEqual(await storage.locator("code").allTextContents(), [initial.modelCacheDirectory, initial.directory]);
    await storage.locator("summary").click();
    await checkScrolling(page, `${locale} model list`);
    const categories = page.locator(".cw-omni-models .cw-model-categories");
    await categories
      .getByRole("button", { name: zh ? "音频" : "Audio", exact: true })
      .click();
    await checkScrolling(page, `${locale} audio list`);
    await categories
      .getByRole("button", { name: zh ? "全部" : "All", exact: true })
      .click();
    if (evidence)
      await page.screenshot({ path: `${evidence}/models-${locale}.png` });
    const card = page
      .locator(".cw-local-card")
      .filter({ hasText: "MOSS-Image-Base" });
    await fetch(base + "/api/local-model-test/hold", {
      method: "POST",
      headers,
    });
    await card
      .getByRole("button", {
        name: zh ? /部署模型|启动模型/ : /Set up model|Start model/,
      })
      .click();
    await page
      .getByRole("heading", {
        name: zh ? "部署 MOSS-Image-Base" : "Set up MOSS-Image-Base",
      })
      .waitFor();
    const facts = page.locator(".cw-omni-models .cw-local-facts");
    const runtimeSpace = facts.locator("div").filter({ has: page.getByText(zh ? "推理环境可用空间" : "Free space for inference environment", { exact: true }) });
    const weightsSpace = facts.locator("div").filter({ has: page.getByText(zh ? "模型权重可用空间" : "Free space for model weights", { exact: true }) });
    assert.equal(await runtimeSpace.locator("dd").textContent(), "80.0 GiB");
    assert.equal(await weightsSpace.locator("dd").textContent(), "40.0 GiB");
    await checkScrolling(page, `${locale} setup wizard`);
    if (evidence)
      await page.screenshot({ path: `${evidence}/wizard-${locale}.png` });
    await page
      .getByRole("button", {
        name: zh ? /下载并启动|启动模型/ : /Download and start|Start model/,
      })
      .click();
    {
      await page
        .getByText(zh ? "正在下载模型" : "Downloading model", { exact: true })
        .waitFor();
      await page.getByText("25%", { exact: true }).waitFor();
      await page.getByText(zh ? /^速度 / : /^Speed /).waitFor();
      await page
        .getByRole("button", {
          name: zh ? "返回本地模型" : "Back to local models",
          exact: true,
        })
        .click();
      await fetch(base + "/api/local-model-test/hold-startup", {
        method: "POST",
        headers,
      });
      const nanoCard = page
        .locator(".cw-local-card")
        .filter({ hasText: "MOSS-TTS-Nano" });
      assert.ok(
        await nanoCard
          .getByRole("button", {
            name: zh ? "启动模型" : "Start model",
            exact: true,
          })
          .isEnabled(),
      );
      await nanoCard
        .getByRole("button", {
          name: zh ? "启动模型" : "Start model",
          exact: true,
        })
        .click();
      await page
        .getByRole("button", {
          name: zh ? "启动模型" : "Start model",
          exact: true,
        })
        .click();
      await page
        .getByText(
          zh
            ? "正在等待模型加载和服务响应"
            : "Waiting for model loading and a service response",
          { exact: true },
        )
        .waitFor();
      if (evidence)
        await page.screenshot({ path: `${evidence}/startup-${locale}.png` });
      const concurrent = await fetch(base + "/api/local-models", {
        headers,
      }).then((result) => result.json());
      assert.equal(
        concurrent.deployments.find(
          (item) => item.recipeId === "moss-image-base",
        ).state,
        "downloading",
      );
      assert.equal(
        concurrent.deployments.find((item) => item.id === nano.id).state,
        "starting",
      );
      await fetch(base + "/api/local-model-test/release-startup", {
        method: "POST",
        headers,
      });
      await waitState(nano.id, "ready");
      await page
        .getByRole("button", {
          name: zh ? "返回本地模型" : "Back to local models",
          exact: true,
        })
        .click();
      await card.getByText("25%", { exact: true }).waitFor();
      await card.getByText(zh ? /^速度 / : /^Speed /).waitFor();
      if (evidence)
        await page.screenshot({ path: `${evidence}/download-${locale}.png` });
      await card
        .getByRole("button", { name: zh ? "查看详情" : "Details", exact: true })
        .click();
      await page
        .getByRole("button", {
          name: zh ? "取消部署" : "Cancel setup",
          exact: true,
        })
        .click();
      await page
        .getByRole("button", {
          name: zh ? "下载并启动" : "Download and start",
          exact: true,
        })
        .waitFor();
      await page
        .getByRole("button", {
          name: zh ? "下载并启动" : "Download and start",
          exact: true,
        })
        .click();
    }
    await fetch(base + "/api/local-model-test/release", {
      method: "POST",
      headers,
    });
    await page
      .getByRole("button", { name: zh ? "完成" : "Done", exact: true })
      .waitFor();
    await page
      .getByRole("button", { name: zh ? "完成" : "Done", exact: true })
      .click();
    await card.getByText(zh ? "运行中" : "Running", { exact: true }).waitFor();
    await page
      .getByRole("button", {
        name: zh ? "关闭设置" : "Close settings",
        exact: true,
      })
      .click();
    await page
      .getByRole("button", { name: zh ? /媒体模型/ : /Multimodal/ })
      .first()
      .click();
    const option = page
      .getByRole("option")
      .filter({ hasText: "OpenMOSS-Team/MOSS-Image-Base" });
    await option.waitFor();
    assert.ok(await option.isEnabled());
    if (evidence)
      await page.screenshot({ path: `${evidence}/picker-${locale}.png` });
    await option.click();
    const ready = await fetch(base + "/api/local-models", { headers }).then(
      (result) => result.json(),
    );
    const deployment = ready.deployments.find(
      (item) => item.recipeId === "moss-image-base",
    );
    const stopped = await fetch(
      base + `/api/local-models/${deployment.id}/stop`,
      { method: "POST", headers },
    );
    assert.equal(stopped.status, 204);
    await page
      .getByRole("button", { name: zh ? /媒体模型/ : /Multimodal/ })
      .first()
      .click();
    await option
      .getByText(zh ? "未启动 · 点击启动" : "Stopped · click to start", {
        exact: true,
      })
      .waitFor();
    await option.click();
    await option
      .getByText(zh ? "运行中" : "Running", { exact: true })
      .waitFor();
    await option.click();
    if (!zh) {
      await page.route("**/api/local-models", async (route) => {
        const response = await route.fetch();
        const json = await response.json();
        json.device = { ...json.device, platform: "Windows", arch: "AMD64", supported: false };
        await route.fulfill({ response, json });
      });
      await page.getByRole("button", { name: "Settings", exact: true }).first().click();
      await page.getByRole("button", { name: "Model connections", exact: true }).first().click();
      await page.getByRole("tab", { name: "Local models", exact: true }).click();
      await page.locator(".cw-local-model-card").getByText("Comfy-Org/minimax-H3", { exact: true }).waitFor();
      assert.equal(await page.locator(".cw-omni-models").count(), 0);
    }
    await page.close();
  }
  console.log(
    "local models: bilingual wheel scrolling, byte progress and speed, concurrent startup, cancellation, resume, ready registration and picker selection passed (fake inference)",
  );
} finally {
  await browser.close();
}
