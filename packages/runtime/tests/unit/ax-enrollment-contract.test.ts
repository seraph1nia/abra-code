import { readFile } from "node:fs/promises";
import { Schema } from "effect";
import { expect, test } from "vite-plus/test";
import {
  parseAxEnrollmentPlan,
  enrollmentDeclarations,
} from "../../src/operator/ax/ax-enrollment-contract.ts";
import { AxEnrollment, validateAxPublicInputs } from "../../src/sandbox/ax-inputs.ts";
import { Enrollment } from "../../src/operator/ax/enrollment.ts";
import { axFixtureEnvironment } from "../helpers/ax-fixture.ts";
import { EnrollmentFixtureNative } from "../helpers/enrollment-fixture.ts";

test("enrollment and qualification share accepted/refused public input and declaration cases", async () => {
  const original = JSON.parse(await readFile("scripts/sandbox/ax/plan.example.json", "utf8"));
  const declarations = enrollmentDeclarations(parseAxEnrollmentPlan(original));
  const cases: Array<{ name: string; valid: boolean; change(value: typeof original): void }> = [
    { name: "default HTTPS", valid: true, change() {} },
    {
      name: "explicit default HTTPS port",
      valid: true,
      change: (v) => {
        v.providers["abra-gateway"].settings.baseURL = "https://provider.test:443/v1";
      },
    },
    {
      name: "unsupported provider port",
      valid: false,
      change: (v) => {
        v.providers["abra-gateway"].settings.baseURL = "https://provider.test:8443/v1";
      },
    },
    {
      name: "nested credential",
      valid: false,
      change: (v) => {
        v.providers["abra-gateway"].models.extra = {
          nested: { access_token: "private-fixture-token" },
        };
      },
    },
    {
      name: "forwarding collision",
      valid: false,
      change: (v) => {
        v.ports = { ax_port: 18446, api_port: 18446, router_port: 18444 };
      },
    },
    {
      name: "reserved preview port",
      valid: false,
      change: (v) => {
        v.ports = { ax_port: 18446, api_port: 18443, router_port: 18444, preview_port: 4096 };
      },
    },
    {
      name: "release mismatch",
      valid: false,
      change: (v) => {
        v.release.ax_revision = "unsupported";
      },
    },
    {
      name: "required declaration missing",
      valid: false,
      change: (v) => {
        v.declarations = declarations.slice(1);
      },
    },
    {
      name: "duplicate declaration",
      valid: false,
      change: (v) => {
        v.declarations = [...declarations.slice(0, -1), declarations[0]];
      },
    },
    {
      name: "oversized declarations",
      valid: false,
      change: (v) => {
        v.declarations = [
          ...declarations,
          ...Array.from({ length: 41 - declarations.length }, (_, index) => ({
            key: "extra-" + index,
            kind: "configmap",
            name: "extra-" + index,
          })),
        ];
      },
    },
  ];
  const accepts = (run: () => unknown) => {
    try {
      run();
      return true;
    } catch {
      return false;
    }
  };
  for (const scenario of cases) {
    const value = structuredClone(original);
    scenario.change(value);
    const native = new EnrollmentFixtureNative(original);
    const enrollment = accepts(() => new Enrollment(value, native));
    const qualification = accepts(() => {
      validateAxPublicInputs(
        { ...axFixtureEnvironment, endpoints: undefined, ...value.ports },
        value.providers,
      );
      Schema.decodeSync(AxEnrollment)({
        version: 2,
        ax_revision: value.release.ax_revision,
        substrate_revision: value.release.substrate_revision,
        installation_uid: axFixtureEnvironment.installation_uid,
        atespace: "default",
        principal: "controller",
        declarations: value.declarations ?? declarations,
      });
    });
    expect({ enrollment, qualification }, scenario.name).toEqual({
      enrollment: scenario.valid,
      qualification: scenario.valid,
    });
    expect(native.writes, scenario.name).toEqual([]);
  }
});
