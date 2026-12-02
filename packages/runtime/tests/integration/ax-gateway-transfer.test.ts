import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, test, vi } from "vite-plus/test";
import { privateCommand, atomicPrivate } from "../../src/sandbox/credential-material.ts";
import { ModelGateway } from "../../src/operator/ax/model-gateway.ts";
import {
  exportGateway,
  restoreGateway,
  validateLoginArchive,
} from "../../src/operator/ax/gateway-transfer.ts";
import { GatewayTransferFixture } from "../helpers/gateway-transfer-fixture.ts";
import { publishGatewayTrust } from "../../src/operator/ax/gateway-trust.ts";
import { nativeObject } from "../../src/operator/ax/operator-native.ts";

test("start preserves refreshed PVC login; export/restore/return retain latest login, keys and source volumes", async () => {
  const root = await mkdtemp(join(tmpdir(), "abra-gateway-transfer-"));
  try {
    const archive = async (value: string) => {
      const path = join(root, "auth");
      await mkdir(path, { recursive: true });
      await writeFile(join(path, "auth.json"), JSON.stringify({ access_token: value }));
      return privateCommand(["tar", "-C", path, "-cf", "-", "."]);
    };
    const original = await archive("original-login"),
      refreshed = await archive("refreshed-login"),
      latest = await archive("latest-login");
    const source = new ModelGateway(new GatewayTransferFixture(), join(root, "source"));
    const sourceNative = source.native as GatewayTransferFixture;
    await source.initialize("chatgpt/explicit-model");
    await source.prepare();
    await atomicPrivate(join(source.state, "scoped.key"), "scoped-original");
    await atomicPrivate(join(source.state, "login.tar"), original);
    sourceNative.login = refreshed;
    await source.start();
    expect(sourceNative.login).toEqual(refreshed); // No restore from the stale local archive.
    const pvc = structuredClone(
      sourceNative.objects.get("persistentvolumeclaim/abra-model/chatgpt-login"),
    );
    const backup = join(root, "before");
    await exportGateway(source, backup);
    expect(await readFile(join(backup, "login.tar"))).toEqual(refreshed);
    const target = new ModelGateway(new GatewayTransferFixture(), join(root, "target"));
    const request = vi.spyOn(target, "request").mockResolvedValue({ data: [{ id: "abra-apply" }] });
    await restoreGateway(target, backup, false);
    const targetNative = target.native as GatewayTransferFixture;
    expect(targetNative.login).toEqual(refreshed);
    expect(await readFile(join(target.state, "scoped.key"), "utf8")).toBe("scoped-original");
    expect(request.mock.calls.every(([path]) => path === "/v1/models")).toBe(true);
    targetNative.login = latest;
    const after = join(root, "after");
    await exportGateway(target, after);
    vi.spyOn(source, "request").mockResolvedValue({ data: [{ id: "abra-apply" }] });
    await restoreGateway(source, after, true);
    expect(sourceNative.login).toEqual(latest);
    expect(sourceNative.objects.get("persistentvolumeclaim/abra-model/chatgpt-login")).toEqual(pvc);
    expect(await readFile(join(backup, "login.tar"))).toEqual(refreshed);
    expect(await readFile(join(source.state, "scoped.key"), "utf8")).toBe("scoped-original");
    // Neither ordinary restore nor recovery can overwrite an existing running writer.
    const writes = [...sourceNative.writes];
    await expect(restoreGateway(source, after, false)).rejects.toThrow(/fresh target/);
    await expect(restoreGateway(source, after, true)).rejects.toThrow(/quiesced/);
    expect(sourceNative.writes).toEqual(writes);
    // Changed backup bytes are refused before any target write.
    await writeFile(join(after, "database.dump"), "changed");
    const fresh = new ModelGateway(new GatewayTransferFixture(), join(root, "fresh"));
    await expect(restoreGateway(fresh, after, false)).rejects.toThrow(/changed/);
    expect((fresh.native as GatewayTransferFixture).writes).toEqual([]);
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});

test("login archives refuse symbolic links and traversal before extraction", async () => {
  const root = await mkdtemp(join(tmpdir(), "abra-login-archive-"));
  try {
    await writeFile(join(root, "auth.json"), "fixture-token");
    await symlink("/unrelated/sentinel", join(root, "link"));
    const archive = join(root, "login.tar");
    await writeFile(
      archive,
      await privateCommand(["tar", "-C", root, "-cf", "-", "auth.json", "link"]),
    );
    await expect(validateLoginArchive(archive)).rejects.toThrow(/unsupported/);
    await writeFile(
      archive,
      await privateCommand([
        "tar",
        "-C",
        root,
        "-cf",
        "-",
        "--transform=s,auth.json,../escape,",
        "auth.json",
      ]),
    );
    await expect(validateLoginArchive(archive)).rejects.toThrow(/unsupported/);
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});

test("existing origin trust tolerates named-volume order and refuses changed CA sources before starting", async () => {
  const root = await mkdtemp(join(tmpdir(), "abra-origin-trust-"));
  try {
    const native = new GatewayTransferFixture(),
      gateway = new ModelGateway(native, root);
    await gateway.initialize("chatgpt/explicit-model");
    await gateway.prepare();
    await publishGatewayTrust(gateway);
    const key = "deployment/ate-system/atenet-egress";
    const original = JSON.parse(JSON.stringify(native.objects.get(key)));
    original.spec.template.spec.volumes.reverse();
    native.objects.set(key, nativeObject(original));
    const writes = [...native.writes];
    await publishGatewayTrust(gateway);
    expect(native.writes).toEqual(writes);
    original.spec.template.spec.volumes.find(
      (v: { name: string }) => v.name === "abra-model-origin",
    ).configMap.name = "foreign-ca";
    native.objects.set(key, nativeObject(original));
    await expect(gateway.start()).rejects.toThrow(/origin trust configuration differs/);
    expect(native.writes).toEqual(writes);
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});
