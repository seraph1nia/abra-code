import { PreviewOrigin } from "@abracode/contracts/web/preview";
import { Schema } from "effect";
import { randomBytes } from "node:crypto";

/** The trusted wrapper hands off a single-use ticket in a POST to the exact preview host. */
export function previewFrame(url: string, issueTicket?: (host: string) => string, open = false) {
  const origin = new URL(url);
  if (
    !Schema.is(PreviewOrigin)(url) ||
    origin.pathname !== "/" ||
    Boolean(issueTicket) !== origin.hostname.endsWith(".abra.localhost")
  )
    throw Error("Invalid preview origin");
  const nonce = randomBytes(18).toString("base64");
  const frame =
    '<iframe title="Sandbox app" name="app" sandbox="allow-scripts allow-forms allow-same-origin"';
  const content = issueTicket
    ? `${open ? "" : frame + "></iframe>"}<form method="post" target="${open ? "_self" : "app"}" action="${origin.origin}/.abra/login"><input name="ticket" type="hidden" value="${issueTicket(origin.host)}"></form><script nonce="${nonce}">document.forms[0].submit()</script>`
    : `${frame} src="${origin.origin}/"></iframe>`;
  return {
    html: `<!doctype html><html><head><meta charset="utf-8"><title>App preview</title><style>html,body,iframe{width:100%;height:100%;border:0;margin:0;display:block}</style></head><body>${content}</body></html>`,
    policy: `default-src 'none'; style-src 'unsafe-inline'; frame-src ${origin.origin}; ${issueTicket ? `script-src 'nonce-${nonce}'; form-action ${origin.origin}; ` : ""}base-uri 'none'; frame-ancestors 'self'`,
  };
}
