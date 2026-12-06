import { Effect } from "effect";
import { CrewError } from "../domain.ts";
import type { ControllerServices, ReportCommands } from "./public-api.ts";
import type { Queries } from "./queries.ts";
/** Public lifecycle commands and read-only queries; implementation adapters remain private. */
export class Controller {
  readonly queries: Queries;
  readonly answerSelection: ControllerServices["answerSelection"];
  constructor(private services: ControllerServices) {
    this.queries = services.queries;
    this.answerSelection = services.answerSelection;
  }

  get presence() {
    return this.services.presence;
  }
  get reports() {
    return this.services.reports;
  }
  get reviews() {
    return this.services.reviews;
  }
  get obligations() {
    return this.services.obligations;
  }
  get communication() {
    return this.services.communication;
  }
  get memory() {
    return this.services.memory;
  }
  get thoughts() {
    return this.services.thoughts;
  }
  get inbox() {
    return this.services.inbox;
  }
  get admission() {
    return this.services.admission;
  }
  reconcileCampaigns = () => this.services.campaigns?.reconcile() ?? Effect.void;
  get execution() {
    return this.services.execution;
  }
  get publication() {
    return this.services.publication;
  }
  get verification() {
    return this.services.verification;
  }
  get attention() {
    return this.services.attention;
  }
  get contexts() {
    return this.services.contexts;
  }
  get leads() {
    return this.services.leads;
  }
  close = () =>
    this.memory.close.pipe(
      Effect.andThen(this.inbox.close),
      Effect.andThen(this.services.execution.close),
    );
  saveVisualSurface = (
    ...args: [
      Parameters<ReportCommands["saveSurface"]>[0],
      Parameters<ReportCommands["saveSurface"]>[1],
      Parameters<ReportCommands["saveSurface"]>[2],
    ]
  ) =>
    this.services.reports.saveSurface(...args, (selection) =>
      this.services.readBinding
        ? this.services.readBinding(selection)
        : Effect.fail(
            new CrewError(
              "UNAVAILABLE",
              "Visual surface binding reader is not configured on Controller",
            ),
          ),
    );
  visualReport = (...args: Parameters<ReportCommands["generate"]>) =>
    args[2].surface
      ? this.saveVisualSurface(args[0], args[1], args[2])
      : this.services.reports.generate(...args);
  supervise = () => this.services.leads.scan().pipe(Effect.andThen(this.services.attention.scan()));
}
