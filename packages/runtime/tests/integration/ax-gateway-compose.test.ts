import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, test, vi } from "vite-plus/test";
import * as material from "../../src/sandbox/credential-material.ts";
import { axRelease } from "../../src/sandbox/ax-contract.ts";
import { ModelGateway } from "../../src/operator/ax/model-gateway.ts";
import { importComposeGateway } from "../../src/operator/ax/gateway-transfer.ts";
import { nativeObject } from "../../src/operator/ax/operator-native.ts";
import { GatewayTransferFixture } from "../helpers/gateway-transfer-fixture.ts";

test("selected Compose import stops only its matching writer and preserves source resources and scoped keys", async () => {
  const root = await mkdtemp(join(tmpdir(), "abra-compose-import-"));
  const command = material.privateCommand;
  try {
    const source = join(root, "source");
    await mkdir(source, { mode: 0o700 });
    await writeFile(join(source, "auth.json"), '{"access_token":"current-login"}');
    await writeFile(
      join(source, "proxy.env"),
      "ABRA_CHATGPT_MODEL=chatgpt/explicit-model\nLITELLM_MASTER_KEY=sk-master\nDATABASE_URL=postgresql://litellm:password@litellm-db:5432/litellm\n",
    );
    await writeFile(join(source, "db.env"), "POSTGRES_PASSWORD=password\n");
    const profile = join(root, "providers.json");
    await writeFile(
      profile,
      JSON.stringify({
        providers: { "abra-gateway": { settings: { apiKey: "scoped-original" } } },
      }),
    );
    const archive = await command(["tar", "-C", source, "-cf", "-", "auth.json"]);
    for (const fault of ["foreign-project", "wrong-image", "foreign-target", "valid"]) {
      const seen: string[][] = [];
      let stopped = false;
      const docker = vi
        .spyOn(material, "privateCommand")
        .mockImplementation(async (args, input, timeout, maxBuffer) => {
          if (args[0] !== "docker") return command(args, input, timeout, maxBuffer);
          seen.push([...args]);
          if (args[1] === "inspect") {
            const service = args[2].endsWith("-litellm-db-1") ? "litellm-db" : "litellm";
            return Buffer.from(
              JSON.stringify([
                {
                  Id: service === "litellm" ? "source-proxy" : "source-database",
                  Config: {
                    Image: fault === "wrong-image" ? "foreign" : axRelease.litellm_image,
                    Labels: {
                      "com.docker.compose.project":
                        fault === "foreign-project" ? "another" : "selected",
                      "com.docker.compose.service": service,
                    },
                  },
                },
              ]),
            );
          }
          if (args[1] === "stop") {
            expect(args[2]).toBe("source-proxy");
            stopped = true;
            return Buffer.from("");
          }
          if (args[1] === "cp") {
            expect(stopped).toBe(true);
            return archive;
          }
          if (args[1] === "exec") return Buffer.from("consistent source database");
          throw Error("Unexpected destructive Docker operation");
        });
      const native = new GatewayTransferFixture(),
        gateway = new ModelGateway(native, join(root, fault));
      await gateway.privateState();
      if (fault === "foreign-target")
        native.objects.set(
          "namespace//abra-model",
          nativeObject({
            kind: "Namespace",
            metadata: {
              name: "abra-model",
              uid: "foreign",
              labels: { "abra.code/owner": "foreign" },
            },
          }),
        );
      vi.spyOn(gateway, "request").mockResolvedValue({ data: [{ id: "abra-apply" }] });
      try {
        if (fault === "valid") {
          expect(await importComposeGateway(gateway, "selected", source, profile)).toMatchObject({
            compose_writer: "stopped",
            source_volumes: "preserved",
          });
          expect(native.login).toEqual(archive);
          expect(await readFile(join(gateway.state, "scoped.key"), "utf8")).toBe("scoped-original");
          expect(seen.filter((args) => args[1] === "stop")).toHaveLength(1);
        } else {
          await expect(
            importComposeGateway(gateway, "selected", source, profile),
          ).rejects.toThrow();
          expect(stopped).toBe(false);
          expect(native.writes).toEqual([]);
        }
        expect(seen.some((args) => ["rm", "rmi", "volume"].includes(args[1]))).toBe(false);
        expect(await readFile(join(source, "auth.json"), "utf8")).toContain("current-login");
      } finally {
        docker.mockRestore();
      }
    }
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});
