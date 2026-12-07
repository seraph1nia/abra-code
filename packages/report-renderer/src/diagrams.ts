import {
  captureText,
  PointerJSON,
  readPreparedBundle,
  rendererSegments,
} from "./renderer-cache.ts";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Schema } from "effect";
import { chromium } from "playwright";
import { createServer } from "vite-plus";
import { launchReportBrowser } from "./browser.ts";
import { createEngineScriptRenderer } from "./prepared-diagram-host.ts";
import { DiagramError, rendered, type DiagramRenderResult } from "./diagram-error.ts";

/** Prepared report assets can also serve the standalone diagram tooling. */
async function loadPreparedEngineScript(): Promise<string | undefined> {
  const installation = fileURLToPath(new URL("../../..", import.meta.url));
  const root = join(installation, ...rendererSegments);
  try {
    const { fingerprint } = Schema.decodeSync(PointerJSON)(
      await captureText(join(root, "current.json"), 4096),
    );
    return (await readPreparedBundle(join(root, fingerprint), fingerprint)).engine;
  } catch {
    return undefined;
  }
}

export async function createDiagramRenderer(options: { cacheDir?: string } = {}) {
  const preparedScript = await loadPreparedEngineScript();
  if (preparedScript) return createEngineScriptRenderer(preparedScript, chromium);

  // Standalone developer diagram tooling also works before preparing the report bundle.
  const server = await createServer({
    configFile: false,
    root: fileURLToPath(new URL("../", import.meta.url)),
    appType: "custom",
    cacheDir:
      options.cacheDir ??
      fileURLToPath(
        new URL(
          `../node_modules/.vite-mermaid/${process.env.NODE_ENV ?? "development"}`,
          import.meta.url,
        ),
      ),
    logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: ["mermaid"] },
    server: { host: "127.0.0.1", port: 0, strictPort: false, open: false },
  });
  let browser: Awaited<ReturnType<typeof launchReportBrowser>> | undefined;
  const close = async () => {
    try {
      await browser?.close();
    } finally {
      await server.close();
    }
  };
  try {
    server.middlewares.use("/__diagram-rendering", (_req, res) => {
      res.setHeader("Content-Type", "text/html");
      res.end(
        '<!doctype html><html><head><link rel="icon" href="data:,"></head><body></body></html>',
      );
    });
    await server.listen();
    browser = await launchReportBrowser();
    const page = await browser.newPage();
    let blocked = false;
    await page.route("**/*", (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const origin = new URL(server.resolvedUrls!.local[0]!).origin;
      if (url.origin === origin && ["document", "script"].includes(request.resourceType()))
        return route.continue();
      blocked = true;
      return route.abort();
    });
    await page.goto(`${server.resolvedUrls!.local[0]}__diagram-rendering`);
    await page.evaluate(
      'import("/src/mermaid-engine.ts").then(module => { globalThis.__abracodeRenderDiagram = module.renderDiagram; })',
    );
    return {
      async render(source: string): Promise<string> {
        blocked = false;
        const result = await page.evaluate(
          (source) =>
            (
              Reflect.get(globalThis, "__abracodeRenderDiagram") as (
                source: string,
              ) => Promise<DiagramRenderResult>
            )(source),
          source,
        );
        if (blocked)
          throw new DiagramError("forbidden", "FORBIDDEN: Diagram attempted a resource request");
        return rendered(result);
      },
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
