import { launchBrowser } from "../engine.mjs";

const web = process.env.CREATION_WEB_URL ?? "http://127.0.0.1:5179";

export async function renderFixture({ probe = false } = {}) {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({ locale: "en-US" });
    await page.addInitScript(() => {
      try { localStorage.setItem("opendirector.modelSetup.v1", "dismissed"); } catch {}
    });
    page.setDefaultTimeout(180000);
    await page.goto(web, { waitUntil: "domcontentloaded" });
    return await page.evaluate(async (probe) => {
      const paint = (color) => {
        const canvas = document.createElement("canvas");
        canvas.width = 64;
        canvas.height = 36;
        const context = canvas.getContext("2d");
        context.fillStyle = color;
        context.fillRect(0, 0, 64, 36);
        return canvas.toDataURL("image/png");
      };
      const tone = () => {
        const rate = 48000;
        const samples = rate * 2;
        const buffer = new ArrayBuffer(44 + samples * 2);
        const view = new DataView(buffer);
        const write = (offset, text) =>
          [...text].forEach((char, index) =>
            view.setUint8(offset + index, char.charCodeAt(0)),
          );
        write(0, "RIFF");
        view.setUint32(4, 36 + samples * 2, true);
        write(8, "WAVEfmt ");
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true);
        view.setUint16(22, 1, true);
        view.setUint32(24, rate, true);
        view.setUint32(28, rate * 2, true);
        view.setUint16(32, 2, true);
        view.setUint16(34, 16, true);
        write(36, "data");
        view.setUint32(40, samples * 2, true);
        for (let i = 0; i < samples; i += 1)
          view.setInt16(
            44 + i * 2,
            Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 12000),
            true,
          );
        const bytes = new Uint8Array(buffer);
        let binary = "";
        for (let i = 0; i < bytes.length; i += 0x8000)
          binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return `data:audio/wav;base64,${btoa(binary)}`;
      };
      const imageClip = (id, src, title) => ({
        id,
        resource: { id: `res-${id}`, kind: "image", title, src },
        inPoint: 0,
        outPoint: 1,
        speed: 1,
        volume: 1,
        muted: false,
      });
      const timeline = {
        fps: 24,
        width: 640,
        height: 360,
        tracks: [
          {
            id: "visual",
            kind: "visual",
            title: "Video track",
            muted: false,
            clips: [
              imageClip("c1", paint("#c0392b"), "red"),
              imageClip("c2", paint("#2c3e99"), "blue"),
            ],
          },
          {
            id: "audio",
            kind: "audio",
            title: "Audio track",
            muted: false,
            clips: [
              {
                id: "a1",
                resource: {
                  id: "res-a1",
                  kind: "audio",
                  title: "tone",
                  src: tone(),
                  durationSeconds: 2,
                },
                start: 0,
                inPoint: 0,
                outPoint: 2,
                speed: 1,
                volume: 0.5,
                muted: false,
              },
            ],
          },
        ],
      };
      const { renderTimelineMp4 } = await import("/src/features/timeline/timelineRender.ts");
      const progress = [];
      const started = performance.now();
      const blob = await renderTimelineMp4(timeline, new AbortController().signal, (fraction) =>
        progress.push(fraction),
      );
      const renderMs = Math.round(performance.now() - started);
      if (probe) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = "";
        for (let i = 0; i < bytes.length; i += 0x8000)
          binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return {
          base64: btoa(binary),
          renderMs,
          progressLast: progress.at(-1),
        };
      }
      const head = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
      const ascii = String.fromCharCode(...head);
      let cancelled = "resolved";
      try {
        const controller = new AbortController();
        controller.abort();
        await renderTimelineMp4(timeline, controller.signal, () => {});
      } catch (error) {
        cancelled = error.name;
      }
      return {
        bytes: blob.size,
        type: blob.type,
        ftyp: ascii.includes("ftyp"),
        progressLast: progress.at(-1),
        cancelled,
      };
    }, probe);
  } finally {
    await browser.close();
  }
}
