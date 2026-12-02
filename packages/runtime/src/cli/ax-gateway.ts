import { spawn } from "node:child_process";
import { once } from "node:events";
import { parseArgs } from "node:util";
import { join, resolve } from "node:path";
import { lstat } from "node:fs/promises";
import { Effect } from "effect";
import { AbsolutePath, LockKey } from "@abracode/contracts/identities";
import { FileLocks } from "../storage/lock.ts";
import { CrewError } from "../errors.ts";
import { CredentialError } from "../sandbox/credential-material.ts";
import { KubeOperator } from "../operator/ax/operator-native.ts";
import { ModelGateway } from "../operator/ax/model-gateway.ts";
import { axRelease } from "../sandbox/ax-contract.ts";
import { modelHost, modelNamespace } from "../operator/ax/gateway-definition.ts";
import { publishGatewayTrust } from "../operator/ax/gateway-trust.ts";
import {
  exportGateway,
  importComposeGateway,
  restoreGateway,
} from "../operator/ax/gateway-transfer.ts";

async function explicitLogin(gateway: ModelGateway, model?: string) {
  await gateway.initialize(model);
  await gateway.prepare();
  await gateway.quiesce();
  await gateway.statePod();
  // Pinned upstream interactive entrypoint. Abra implements no OAuth or token refresh.
  const argv = gateway.native.kubeArgs([
    "-n",
    modelNamespace,
    "exec",
    "litellm-state",
    "--",
    "env",
    "CHATGPT_TOKEN_DIR=/login",
    "python",
    "-u",
    "-c",
    "from litellm.llms.chatgpt.authenticator import Authenticator; Authenticator().get_access_token()",
  ]);
  const child = spawn(argv[0], argv.slice(1), { stdio: "inherit" });
  let interrupted = false;
  const stop = () => {
    interrupted = true;
    child.kill("SIGTERM");
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  try {
    const [code] = await once(child, "exit");
    if (code !== 0 || interrupted) throw new CredentialError("explicit_login_unconfirmed");
  } finally {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
    await gateway.stopStatePod();
  }
  return { login: "completed", next_action: "start" };
}

export async function runAxGateway() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      kubeconfig: { type: "string" },
      context: { type: "string", default: "ax-local" },
      state: { type: "string" },
      owner: { type: "string", default: "abra-local" },
      model: { type: "string" },
      backup: { type: "string" },
      "compose-project": { type: "string" },
      "compose-directory": { type: "string" },
      "provider-profile": { type: "string" },
    },
  });
  const action = positionals[0];
  if (
    positionals.length !== 1 ||
    !values.kubeconfig ||
    !values.state ||
    ![
      "prepare",
      "start",
      "trust",
      "key",
      "probe",
      "export",
      "restore",
      "recover",
      "import-compose",
      "login",
    ].includes(action)
  )
    throw Error("Usage: pnpm ax:gateway ACTION --kubeconfig FILE --state PRIVATE_STATE [OPTIONS]");
  const gateway = new ModelGateway(
    new KubeOperator(resolve(values.kubeconfig), values.context),
    resolve(values.state),
    values.owner,
  );
  try {
    await gateway.privateState();
    const operation = async () => {
      switch (action) {
        case "import-compose":
          if (
            !values["compose-project"] ||
            !values["compose-directory"] ||
            !values["provider-profile"]
          )
            throw Error("Select explicit Compose inputs");
          return importComposeGateway(
            gateway,
            values["compose-project"],
            values["compose-directory"],
            values["provider-profile"],
          );
        case "export":
          if (!values.backup) throw Error("Select a new backup directory");
          return exportGateway(gateway, values.backup);
        case "restore":
        case "recover":
          if (!values.backup) throw Error("Select a private backup");
          return restoreGateway(gateway, values.backup, action === "recover");
        case "probe":
          return gateway.probe();
        case "login":
          return explicitLogin(gateway, values.model);
        default:
          await gateway.initialize(values.model);
          if (action === "prepare") await gateway.prepare();
          if (action === "start") {
            await gateway.start();
            await publishGatewayTrust(gateway);
            await gateway.key();
          }
          if (action === "trust") await publishGatewayTrust(gateway);
          if (action === "key") await gateway.key();
          return {
            action,
            host: modelHost,
            image: axRelease.litellm_image,
            credentials: "private",
          };
      }
    };
    const result = await Effect.runPromise(
      new FileLocks(AbsolutePath.make(gateway.state)).with(LockKey.make("operation"), () =>
        Effect.tryPromise({ try: operation, catch: CrewError.from }),
      ),
    );
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    const reason =
      (error instanceof CredentialError || error instanceof CrewError) &&
      /^(gateway_[a-z0-9_]+|issuer_unavailable|explicit_login_unconfirmed|LOCKED)$/.test(error.code)
        ? error.code
        : "private_state_or_native_access_unavailable";
    const detail =
      error instanceof CrewError && error.code.startsWith("AX_GATEWAY_") ? error.message : reason;
    console.error(
      "AX model gateway operation failed: " +
        detail +
        ". Private state and prior volumes were preserved; inspect configuration, route, backup and explicit reauthentication requirements.",
    );
    process.exitCode = 1;
  }
}

/** Read-only prerequisite validation for the explicitly selected current gateway. */
export async function checkAxGateway(
  kubeconfig: string,
  state: string,
  context = "ax-local",
  owner = "abra-local",
) {
  for (const name of [
    "private.json",
    "scoped.key",
    "tls/ca.pem",
    "tls/server.crt",
    "tls/server.key",
  ])
    if (!(await lstat(join(state, name))).isFile())
      throw Error("Current private gateway material is required");
  const gateway = new ModelGateway(new KubeOperator(kubeconfig, context), state, owner);
  const { resources, found } = await gateway.preflight();
  if (found.size !== resources.length)
    throw Error("Prepare the selected current gateway before native acceptance");
}
