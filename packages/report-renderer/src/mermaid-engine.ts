import { sanitizeDiagramSVG } from "@abracode/presentation/diagram-svg";
import { diagramSourcePolicy } from "@abracode/contracts/presentation/diagrams";
import mermaid from "mermaid";
import { DiagramError, type DiagramRenderResult } from "./diagram-error.ts";

// Authoring/build tooling only: this engine is never imported by the report.
mermaid.initialize({
  startOnLoad: false,
  htmlLabels: false,
  flowchart: { htmlLabels: false },
  securityLevel: "strict",
  suppressErrorRendering: true,
  theme: "base",
  fontFamily: "ui-sans-serif, system-ui, sans-serif",
  themeVariables: {
    primaryColor: "#e4ebdf",
    primaryTextColor: "#26342e",
    primaryBorderColor: "#426c4d",
    lineColor: "#57635c",
    secondaryColor: "#f5f3ed",
    tertiaryColor: "#fffefb",
  },
});

let nextId = 0;

async function render(source: string) {
  // Rendering can fail after parsing, so validation deliberately does both.
  const policy = diagramSourcePolicy(source);
  if (policy) throw new DiagramError("forbidden", `FORBIDDEN: ${policy}`);
  try {
    await mermaid.parse(source);
  } catch (error) {
    throw new DiagramError(
      "syntax",
      `SYNTAX: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const host = document.createElement("div");
  host.style.cssText = "position:absolute;left:-100000px;top:0;width:1080px";
  document.body.append(host);
  try {
    const { svg } = await mermaid.render(`report-mermaid-${++nextId}`, source, host);
    // Mermaid's percentage widths otherwise stretch narrow, tall diagrams.
    // Keep natural text size and let the component scroll wide diagrams locally.
    const graphic = sanitizeDiagramSVG(svg);
    if (!graphic) throw new DiagramError("forbidden", "FORBIDDEN: Invalid diagram SVG");
    host.replaceChildren(graphic);
    const { width, height } = graphic.viewBox.baseVal;
    if (width > 0 && height > 0) {
      graphic.setAttribute("width", String(width));
      graphic.setAttribute("height", String(height));
      graphic.style.maxWidth = "none";
    }
    return host.innerHTML;
  } finally {
    host.remove();
  }
}

export async function renderDiagram(source: string): Promise<DiagramRenderResult> {
  try {
    return { svg: await render(source) };
  } catch (error) {
    return {
      error: {
        reason: error instanceof DiagramError ? error.reason : "render",
        message: error instanceof Error ? error.message : String(error),
      },
    };
  }
}
