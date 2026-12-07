import { resolve } from "node:path";
import { build, type Plugin } from "vite-plus";

/** Both sides of the diagram worker are compiled with the portable viewer. */
export function rendererManifest(installation: string): Plugin {
  return {
    name: "portable-diagram-assets",
    async generateBundle() {
      for (const [entry, format, fileName] of [
        ["mermaid-engine.ts", "iife", "diagram-engine.js"],
        ["prepared-diagram-host.ts", "cjs", "diagram-host.cjs"],
      ] as const) {
        const result = await build({
          root: resolve(installation, "apps/report"),
          configFile: false,
          publicDir: false,
          logLevel: "error",
          build: {
            write: false,
            target: "esnext",
            minify: true,
            lib: {
              entry: resolve(installation, "packages/report-renderer/src", entry),
              formats: [format],
              name: "AbraDiagram",
            },
            rolldownOptions: { external: ["node:crypto"], output: { codeSplitting: false } },
          },
        });
        const outputs = (Array.isArray(result) ? result : [result]).flatMap((output) =>
          "output" in output ? output.output : [],
        );
        const chunks = outputs.filter((output) => output.type === "chunk");
        if (chunks.length !== 1 || outputs.some((output) => output.type === "asset"))
          throw Error("Diagram worker must compile to one self-contained module per entry");
        this.emitFile({ type: "asset", fileName, source: chunks[0]!.code });
      }
    },
  };
}
