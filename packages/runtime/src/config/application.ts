import { Effect, Semaphore } from "effect";
import { type Config } from "../domain.ts";
import { type Records } from "../storage/store.ts";
import { type Onboarding } from "./onboard.ts";
import { loadPersonalConfig } from "./load.ts";
import { type Git } from "../git/repository.ts";
import { verifyTeamRepositories } from "./team-resources.ts";
import {
  declarationDigest,
  declarationOutcome,
  saveDeclarationOutcome,
  type DeclarationOutcome,
} from "./declarations.ts";

/** YAML is intent; native registrations and per-declaration outcomes remain observed evidence. */
export class ConfigApplication {
  private readonly applies = Semaphore.makeUnsafe(1);
  constructor(
    private config: Config,
    private records: Records,
    private onboarding: Onboarding,
    private teamGit?: Git,
  ) {}
  dispatch = () => ({ models: this.config.models, profiles: this.config.profiles });
  status = () =>
    Effect.gen({ self: this }, function* () {
      const fresh = yield* loadPersonalConfig(this.config.home);
      const registered = yield* this.records.projects;
      const outcomes: DeclarationOutcome[] = [];
      for (const declaration of fresh.repositories) {
        const saved = yield* declarationOutcome(this.records, declaration.id);
        const digest = declarationDigest(declaration);
        const project = registered.find((p) => p.id === declaration.id);
        outcomes.push(
          saved?.digest === digest && saved.status === "apply-failed"
            ? saved
            : project?.declaration_digest === digest
              ? {
                  id: declaration.id,
                  digest,
                  status:
                    project.openspec && project.verification.length
                      ? "registered/ready"
                      : "registered/setup-blocked",
                }
              : saved?.digest === digest
                ? saved
                : { id: declaration.id, digest, status: "declared/pending" },
        );
      }
      for (const project of registered.filter(
        (p) => !fresh.repositories.some((d) => d.id === p.id),
      ))
        outcomes.push({
          id: project.id,
          digest: project.declaration_digest ?? "",
          status: "retained/undeclared",
        });
      return outcomes;
    });
  apply = () =>
    this.applies.withPermit(
      Effect.gen({ self: this }, function* () {
        const fresh = yield* loadPersonalConfig(this.config.home);
        if (this.teamGit)
          yield* verifyTeamRepositories(
            this.config,
            fresh.repositories,
            yield* this.records.projects,
            this.teamGit,
          );
        // Process-wide model/host settings require restart; repository application is explicit.
        this.config.repositories = fresh.repositories;
        this.config.config_digest = fresh.config_digest;
        for (const declaration of fresh.repositories) {
          const registration = this.teamGit
            ? this.onboarding.reconcileDeclaration(declaration)
            : this.onboarding.register(declaration);
          yield* registration.pipe(
            Effect.catch((error) =>
              saveDeclarationOutcome(this.records, {
                id: declaration.id,
                digest: declarationDigest(declaration),
                status: "apply-failed",
                error: error.message.slice(0, 1024),
              }),
            ),
          );
        }
        return yield* this.status();
      }),
    );
}
