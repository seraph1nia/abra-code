import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { getCACertificates, setDefaultCACertificates } from "node:tls";
import type { TestContext } from "vite-plus/test";
import { command } from "../e2e/install.ts";
import { freeLoopbackPort, teamTestCertificate } from "./team-tls.ts";
import { eventually } from "../e2e/native-timing.ts";

/** Real shipped Dex profile with private signing store, loopback TLS and an owned Compose project. */
export async function dexProvider(t: TestContext, root: string, origin: string) {
  const port = await freeLoopbackPort();
  const issuer = `https://127.0.0.1:${port}/dex`;
  const trust = await teamTestCertificate(root);
  const ca = getCACertificates("default");
  setDefaultCACertificates([...ca, await readFile(trust.cert, "utf8")]);
  t.onTestFinished(() => setDefaultCACertificates(ca));
  const source =
    (await readFile("examples/team-web/dex.yaml", "utf8"))
      .replace("http://dex.localhost:5556/dex", issuer)
      .replace(
        "http: 0.0.0.0:5556",
        "https: 0.0.0.0:5556\n  tlsCert: /etc/dex/tls.crt\n  tlsKey: /etc/dex/tls.key",
      )
      .replace("http://web.abra.localhost:4097", origin)
      .replace("type: memory", "type: sqlite3\n  config:\n    file: /tmp/abra-dex-test.sqlite") +
    "  - email: dana@example.test\n    username: Dana\n    userID: 8e539f7c-52ed-442c-8811-c5581971a4b9\n    hash: *demo\n    groups: [Docs]\n";
  const file = join(root, "dex.yaml"),
    override = join(root, "compose.yaml");
  await writeFile(file, source);
  await writeFile(
    override,
    `services:\n  dex:\n    user: "${process.getuid!()}:${process.getgid!()}"\n    ports: !override ["127.0.0.1:${port}:5556"]\n    volumes:\n      - "${file}:/etc/dex/abra.yaml:ro"\n      - "${trust.cert}:/etc/dex/tls.crt:ro"\n      - "${trust.key}:/etc/dex/tls.key:ro"\n`,
  );
  const project = "abra-mission-dex-" + randomUUID();
  const compose = (...args: string[]) =>
    command("docker", [
      "compose",
      "--profile",
      "team-web",
      "-p",
      project,
      "-f",
      resolve("compose.yaml"),
      "-f",
      override,
      ...args,
    ]);
  let closed = false;
  const close = async () => {
    if (!closed) {
      await compose("down");
      closed = true;
    }
  };
  t.onTestFinished(close);
  await compose("up", "-d", "dex");
  await eventually(async () =>
    fetch(issuer + "/.well-known/openid-configuration").then(
      (r) => r.ok || undefined,
      () => undefined,
    ),
  );
  return { issuer, project, close, logs: () => compose("logs", "dex") };
}
