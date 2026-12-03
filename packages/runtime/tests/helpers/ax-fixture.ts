import { randomUUID } from "node:crypto";
import {
  AbsolutePath,
  ActorUid,
  AxInstallationUid,
  AxTaskUid,
  AxProfileUid,
} from "@abracode/contracts/identities";
export const axFixtureEnvironment = {
  mode: "ax" as const,
  state_directory: AbsolutePath.make("/fixture"),
  installation_uid: AxInstallationUid.make("00000000-0000-4000-8000-000000000001"),
  atespace: "abra",
  workspace: "workspace-v1",
  gateway: "gateway-v1",
  access_boundary: "isolated-installation" as const,
  ax_port: 18446,
  endpoints: {
    version: 1 as const,
    ax: { url: "https://127.0.0.1:30446", servername: "ax.abra.internal" },
    api: { url: "https://127.0.0.1:30443", servername: "api.ate-system.svc" },
    router: { url: "https://127.0.0.1:30444", servername: "atenet-router.ate-system.svc" },
  },
};
export const axFixtureTask = (name = "worker") => ({
  name,
  uid: ActorUid.make(randomUUID()),
  profile_uid: AxProfileUid.make(randomUUID()),
  ax: {
    installation_uid: axFixtureEnvironment.installation_uid,
    atespace: axFixtureEnvironment.atespace,
    task_uid: AxTaskUid.make(randomUUID()),
  },
});
