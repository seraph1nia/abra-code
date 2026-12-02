import { expect, test } from "vite-plus/test";
import { prepareWorkerRegistry, publishWorker } from "./worker.ts";

test("worker publication pins the pushed image and uses the native registry", async () => {
  const calls: string[][] = [];
  const digest = "sha256:" + "a".repeat(64);
  const image = await publishWorker(async (_name, args) => {
    calls.push(args);
    return "digest: " + digest;
  }, "localhost:5001/abra-worker:fixture");
  expect(image).toBe("localhost:5001/abra-worker@" + digest);
  expect(calls.map((args) => args[1])).toEqual(["build", "build", "push"]);
  await expect(publishWorker(async () => "", "remote.example/worker:latest")).rejects.toThrow(
    /task-owned/,
  );
  await expect(
    publishWorker(async () => "no digest", "localhost:5001/abra-worker:fixture"),
  ).rejects.toThrow(/immutable/);
});

test("foreign, stopped or wrong-digest registries refuse without mutation", async () => {
  for (const change of [
    { image: "foreign:latest" },
    { status: "exited" },
    { digest: "sha256:wrong" },
  ]) {
    const calls: string[][] = [];
    await expect(
      prepareWorkerRegistry(async (args) => {
        calls.push(args);
        if (args[1] === "ps") return "existing";
        if (args[1] === "inspect")
          return JSON.stringify([
            {
              Config: { Image: change.image ?? "registry:2" },
              Image: "image-id",
              HostConfig: {
                PortBindings: { "5000/tcp": [{ HostIp: "127.0.0.1", HostPort: "5001" }] },
              },
              State: { Status: change.status ?? "running" },
            },
          ]);
        if (args[1] === "image")
          return JSON.stringify([
            {
              RepoDigests: [
                change.digest ??
                  "sha256:a3d8aaa63ed8681a604f1dea0aa03f100d5895b6a58ace528858a7b332415373",
              ],
            },
          ]);
        throw Error("unexpected write");
      }),
    ).rejects.toThrow(/conflict/);
    expect(calls.every((args) => ["ps", "inspect", "image"].includes(args[1]))).toBe(true);
  }
});

test("matching registry and native network are reused without a write", async () => {
  const calls: string[][] = [];
  await prepareWorkerRegistry(async (args) => {
    calls.push(args);
    if (args[1] === "ps") return "existing";
    if (args[1] === "inspect")
      return JSON.stringify([
        {
          Config: { Image: "registry:2" },
          Image: "image-id",
          HostConfig: {
            PortBindings: { "5000/tcp": [{ HostIp: "127.0.0.1", HostPort: "5001" }] },
          },
          State: { Status: "running" },
        },
      ]);
    if (args[1] === "image")
      return JSON.stringify([
        {
          RepoDigests: [
            "registry@sha256:a3d8aaa63ed8681a604f1dea0aa03f100d5895b6a58ace528858a7b332415373",
          ],
        },
      ]);
    if (args[2] === "inspect")
      return JSON.stringify([{ Containers: { id: { Name: "kind-registry" } } }]);
    throw Error("unexpected write");
  });
  expect(calls).toHaveLength(4);
});
