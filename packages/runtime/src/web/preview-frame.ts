/** This trusted same-origin wrapper permits exactly one validated app frame. */
export function previewFrame(url: string) {
  const origin = new URL(url);
  if (!Schema.is(PreviewOrigin)(url) || origin.pathname !== "/")
    throw new Error("Invalid preview origin");
  return {
    html: `<!doctype html><html><head><meta charset="utf-8"><title>App preview</title><style>html,body,iframe{width:100%;height:100%;border:0;margin:0;display:block}</style></head><body><iframe title="Sandbox app" sandbox="allow-scripts allow-forms allow-same-origin" src="${origin.origin}/"></iframe></body></html>`,
    policy: `default-src 'none'; style-src 'unsafe-inline'; frame-src ${origin.origin}; base-uri 'none'; frame-ancestors 'self'`,
  };
}
import { PreviewOrigin } from "@abracode/contracts/web/preview";
import { Schema } from "effect";
