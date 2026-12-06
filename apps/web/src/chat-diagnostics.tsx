export function ChatDiagnostics() {
  return (
    <details className="muted">
      <summary>Chat connection and model help</summary>
      <p>
        From the AbraCode installation, run <code>pnpm doctor</code> to check the service and
        configured model. If the service is offline, run <code>pnpm service:start</code>. If the
        model needs provider sign-in, run <code>pnpm auth</code> with the service running, then send
        your question again. A listed model still needs a successful request to confirm access.
      </p>
    </details>
  );
}
