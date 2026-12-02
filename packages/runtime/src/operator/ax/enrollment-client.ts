import { publishEndpointConfiguration } from "./enrollment-endpoints.ts";
import { chmod, copyFile, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect, Schema } from "effect";
import { AbsolutePath, LockKey } from "@abracode/contracts/identities";
import { FileLocks } from "../../storage/lock.ts";
import { sha256Json } from "../../digest.ts";
import { CrewError } from "../../errors.ts";
import { axRelease } from "../../sandbox/ax-contract.ts";
import { enrollmentDeclarations, type AxEnrollmentPlan } from "./ax-enrollment-contract.ts";
import { AxEnrollment } from "../../sandbox/ax-inputs.ts";
import {
  atomicPrivate,
  candidateConnection,
  CredentialEnrollment,
  CredentialMetadata,
  privateJson,
  readPrivateJson,
  publishCredentials,
  tokenClaims,
  validateCandidate,
  type Candidate,
} from "../../sandbox/credential-material.ts";
import { NativeCredentialIssuer } from "../../sandbox/credential-renewal.ts";
import { controllerPrincipal } from "./enrollment-resources.ts";
import { EnrollmentOperation } from "./enrollment-operation.ts";
import { EnrollmentNative } from "./operator-native.ts";
import type { validateEnrollmentPlatform } from "./enrollment-platform.ts";

const Stage = Schema.Struct({
  installation: Schema.String,
  operation: Schema.String,
  enrollment: CredentialEnrollment,
  metadata: CredentialMetadata,
  candidate: Schema.Struct({
    "kube.token": Schema.String,
    "api.token": Schema.String,
    "client.pem": Schema.String,
    "ca.pem": Schema.String,
    "connection.json": Schema.String,
  }),
});

/** Retain private material once before publishing its related files. Retrying publication
 * reuses this staged generation, never a newly generated model key or native identity. */
export async function publishEnrollmentClient(
  native: EnrollmentNative,
  operation: EnrollmentOperation,
  local: Awaited<ReturnType<typeof validateEnrollmentPlatform>>,
) {
  const state = operation.state,
    plan: AxEnrollmentPlan = native.plan;
  const stagePath = join(state, "client/enrollment-material-" + operation.value.id + ".json");
  let rawStage = await readPrivateJson(stagePath);
  if (rawStage !== undefined) {
    const previous = Schema.decodeUnknownSync(Stage)(rawStage);
    if (
      previous.installation !== local.installation_uid ||
      previous.operation !== operation.value.id
    )
      throw Error("Staged enrollment material belongs to another operation");
    if (previous.metadata.expires_at <= Date.now() / 1000 + 10) {
      await atomicPrivate(
        stagePath + ".expired-" + previous.metadata.generation,
        await readFile(stagePath),
      );
      rawStage = undefined; // Explicit renewal of short-lived tokens preserves native/model keys.
    }
  }
  let stage: typeof Stage.Type;
  if (rawStage !== undefined) {
    stage = Schema.decodeUnknownSync(Stage)(rawStage);
    if (stage.installation !== local.installation_uid || stage.operation !== operation.value.id)
      throw Error("Staged enrollment material belongs to another operation");
  } else {
    const account = await native.get("serviceaccount", "controller", "abra-client");
    if (!account?.metadata.uid) throw Error("Controller principal UID unavailable");
    const candidate: Candidate = {
      "kube.token": await native.k([
        "-n",
        "abra-client",
        "create",
        "token",
        "controller",
        "--duration=8h",
      ]),
      "api.token": await native.k([
        "-n",
        "abra-client",
        "create",
        "token",
        "controller",
        "--duration=8h",
        "--audience=api.ate-system.svc",
      ]),
      "client.pem": await native.k([
        "-n",
        "abra-client",
        "exec",
        "controller-tunnel",
        "--",
        "cat",
        "/identity/client.pem",
      ]),
      "ca.pem": await native.k([
        "-n",
        "abra-client",
        "exec",
        "controller-tunnel",
        "--",
        "cat",
        "/identity/ca.pem",
      ]),
      "connection.json": await native.k(["config", "view", "--minify", "--raw", "-o", "json"]),
    };
    const claims = tokenClaims(candidate["kube.token"]);
    const enrollment = Schema.decodeSync(CredentialEnrollment)({
      schema_version: 1,
      cluster_uid: local.installation_uid,
      principal: controllerPrincipal,
      principal_uid: account.metadata.uid,
      route_pod: "controller-tunnel",
      kube_audience: typeof claims.aud === "string" ? claims.aud : claims.aud[0],
      router_identity: "spiffe://cluster.local/ns/abra-client/sa/controller",
    });
    // Drop administrator users, proxy URLs and other auth before retaining staging bytes.
    candidate["connection.json"] = Buffer.from(
      JSON.stringify({ clusters: [{ cluster: candidateConnection(candidate) }] }),
    );
    const metadata = Schema.decodeSync(CredentialMetadata)(
      validateCandidate(candidate, enrollment, Date.now() / 1000),
    );
    stage = {
      installation: local.installation_uid,
      operation: operation.value.id,
      enrollment,
      metadata,
      candidate: {
        "kube.token": candidate["kube.token"].toString("base64"),
        "api.token": candidate["api.token"].toString("base64"),
        "client.pem": candidate["client.pem"].toString("base64"),
        "ca.pem": candidate["ca.pem"].toString("base64"),
        "connection.json": candidate["connection.json"].toString("base64"),
      },
    };
    await privateJson(stagePath, stage);
  }
  const host =
    plan.endpoint_host ??
    (
      await native.k([
        "get",
        "node",
        local.node,
        "-o",
        "jsonpath={.status.addresses[?(@.type=='InternalIP')].address}",
      ])
    )
      .toString()
      .trim();
  const endpoints = await publishEndpointConfiguration(
    state,
    plan,
    host,
    local.installation_uid,
    false,
  );
  const environment = {
    endpoints,
    mode: "ax",
    state_directory: state,
    installation_uid: local.installation_uid,
    atespace: "default",
    workspace: plan.workspace.metadata!.name,
    gateway: plan.gateway.metadata!.name,
    access_boundary: "isolated-installation",
    ...(plan.ports.preview_port ? { preview_port: plan.ports.preview_port } : {}),
    ...(plan.verification_gateway && {
      verification_gateway: plan.verification_gateway.metadata!.name,
    }),
  };
  const enrollment = Schema.decodeSync(AxEnrollment)({
    version: 2,
    ax_revision: axRelease.ax_revision,
    substrate_revision: axRelease.substrate_revision,
    installation_uid: local.installation_uid,
    atespace: "default",
    principal: controllerPrincipal,
    declarations: enrollmentDeclarations(plan),
  });
  const key = "private/" + operation.value.id + "/" + stage.metadata.generation;
  const expected = sha256Json({ stage, environment, enrollment, providers: plan.providers, local });
  const step = await operation.prepare(key, expected, null, expected);
  if (step.complete) return environment;
  const candidate: Candidate = {
    "kube.token": Buffer.from(stage.candidate["kube.token"], "base64"),
    "api.token": Buffer.from(stage.candidate["api.token"], "base64"),
    "client.pem": Buffer.from(stage.candidate["client.pem"], "base64"),
    "ca.pem": Buffer.from(stage.candidate["ca.pem"], "base64"),
    "connection.json": Buffer.from(stage.candidate["connection.json"], "base64"),
  };
  validateCandidate(candidate, stage.enrollment, Date.now() / 1000);
  await Effect.runPromise(
    new FileLocks(AbsolutePath.make(join(state, "client"))).with(LockKey.make("credentials"), () =>
      Effect.tryPromise({
        try: async () => {
          await publishCredentials(state, candidate, stage.metadata);
          await privateJson(join(state, "client/credential-enrollment.json"), stage.enrollment);
          await new NativeCredentialIssuer(state).verify(stage.enrollment);
          await privateJson(join(state, "client/ax-enrollment.json"), enrollment);
          await privateJson(join(state, "client/local-installation.json"), local);
          await privateJson(join(state, "client/credential-health.json"), {
            schema_version: 1,
            state: "healthy",
            generation: stage.metadata.generation,
            expires_at: stage.metadata.expires_at,
            renew_after: stage.metadata.renew_after,
            checked_at: Date.now() / 1000,
          });
          await mkdir(join(state, "bin"), { recursive: true, mode: 0o700 });
          await copyFile(native.ateCli, join(state, "bin/kubectl-ate"));
          await chmod(join(state, "bin/kubectl-ate"), 0o700);
          await privateJson(join(state, "providers.json"), plan.providers);
          await publishEndpointConfiguration(state, plan, host, local.installation_uid);
          // Publication of the usable environment is last; qualification is still separate.
          await privateJson(join(state, "coding-execution.json"), environment);
        },
        catch: CrewError.from,
      }),
    ),
  );
  await operation.observed(key, expected);
  return environment;
}
