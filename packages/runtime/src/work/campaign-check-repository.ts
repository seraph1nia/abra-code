import type { DatabaseSync } from "node:sqlite";
import { Effect, Schema } from "effect";
import {
  CampaignId,
  OperationId,
  ContentHash,
  AbsolutePath,
  type RequestId,
} from "@abracode/contracts/identities";
import {
  CampaignCheckRecord,
  CampaignCheckCustody,
  CampaignCheckResult,
  CheckpointInput,
} from "./campaign-check.ts";
import { CampaignInputSchema, CampaignStage, normalizeCampaign, oracleDigest } from "./campaign.ts";
import { canonicalJSON } from "../presentation/identity.ts";
import { sha256 } from "../digest.ts";
import { ensure } from "../domain.ts";
import { runTransaction, sqlEffect } from "./sqlite.ts";
import type { AxEnvironment } from "../config/contracts.ts";
import { committedScope } from "../invalidations.ts";
import { actorName } from "../sandbox/task.ts";
import { campaignTaskIdentity } from "./campaign-check.ts";

export class CampaignCheckRepository {
  constructor(private readonly db: DatabaseSync) {}
  private mutate<A>(action: () => A) {
    return sqlEffect(() => runTransaction(this.db, action)).pipe(
      Effect.tap(() => committedScope({ finder: true, work_all: true })),
    );
  }
  private event(campaign: CampaignId, kind: string, detail: unknown) {
    this.db
      .prepare("INSERT INTO campaign_events(campaign_id,kind,detail_json) VALUES(?,?,?)")
      .run(campaign, kind, canonicalJSON(detail));
  }
  private stage(id: CampaignId, key: string) {
    const row = this.db
      .prepare("SELECT definition_json FROM campaign_stages WHERE campaign_id=? AND stage_key=?")
      .get(id, key);
    ensure(row, "CAMPAIGN_STAGE", "Campaign stage is unavailable in this controller");
    return Schema.decodeSync(Schema.fromJsonString(CampaignStage), { reportInput: false })(
      String(row.definition_json),
    );
  }
  prepare(
    id: CampaignId,
    stage: string,
    request: RequestId,
    input: typeof CheckpointInput.Type,
    environment: typeof AxEnvironment.Type,
    artifactPath: (operation: OperationId) => AbsolutePath,
  ) {
    return this.mutate(() => {
      input = Schema.decodeSync(CheckpointInput)(input);
      ensure(
        input.campaign_id === id && input.stage_key === stage,
        "CAMPAIGN_CHECK_IDENTITY",
        "Check input belongs to another campaign or stage",
      );
      const definition = this.stage(id, stage);
      const row = this.db.prepare("SELECT request_input FROM campaigns WHERE id=?").get(id)!;
      const campaign = normalizeCampaign(
        Schema.decodeSync(Schema.fromJsonString(CampaignInputSchema), { reportInput: false })(
          String(row.request_input),
        ),
      );
      ensure(
        input.definition_digest === sha256(canonicalJSON(campaign)) &&
          input.oracle_digest === oracleDigest(definition.oracle),
        "CAMPAIGN_CHECK_IDENTITY",
        "Check input differs from immutable campaign scope",
      );
      const operation = OperationId.make(
        "campaign-check-" + sha256(canonicalJSON([id, request])).slice(0, 40),
      );
      const input_hash = ContentHash.make(sha256(canonicalJSON(input)));
      if (
        this.db
          .prepare("SELECT operation_id FROM campaign_checks WHERE operation_id=?")
          .get(operation)
      ) {
        const old = this.readCheck(operation);
        ensure(
          old.campaign_id === id &&
            old.stage_key === stage &&
            old.input_hash === input_hash &&
            canonicalJSON(old.custody.environment) === canonicalJSON(environment),
          "REQUEST_REBIND",
          "Check request belongs to different immutable inputs or native identity",
        );
        return old;
      }
      ensure(
        !this.db
          .prepare(
            "SELECT 1 FROM campaign_checks WHERE campaign_id=? AND stage_key=? AND json_extract(custody_json,'$.state')<>'retired' LIMIT 1",
          )
          .get(id, stage),
        "CAMPAIGN_CHECK_BUSY",
        "Observe or stop the existing stage check before creating another operation",
      );
      const generation = Number(
        this.db
          .prepare(
            "SELECT COALESCE(MAX(generation),-1)+1 AS generation FROM campaign_checks WHERE campaign_id=? AND stage_key=?",
          )
          .get(id, stage)!.generation,
      );
      const custody = Schema.decodeSync(CampaignCheckCustody)({
        state: "prepared",
        environment,
        artifact_path: artifactPath(operation),
      });
      this.db
        .prepare(
          "INSERT INTO campaign_checks(operation_id,campaign_id,stage_key,generation,input_hash,input_json,custody_json) VALUES(?,?,?,?,?,?,?)",
        )
        .run(
          operation,
          id,
          stage,
          generation,
          input_hash,
          canonicalJSON(input),
          canonicalJSON(custody),
        );
      this.event(id, "check-prepared", { operation, stage, generation, input_hash });
      this.db
        .prepare(
          "UPDATE campaign_stages SET accepted_operation_id=NULL WHERE campaign_id=? AND stage_key=?",
        )
        .run(id, stage);
      return this.readCheck(operation);
    });
  }
  update(
    expected: CampaignCheckRecord,
    change: (current: CampaignCheckRecord) => {
      custody?: Partial<Omit<typeof CampaignCheckCustody.Type, "environment">>;
      result?: typeof CampaignCheckResult.Type;
    },
  ) {
    return this.mutate(() => {
      const current = this.readCheck(expected.operation_id);
      ensure(
        current.input_hash === expected.input_hash &&
          current.generation === expected.generation &&
          current.campaign_id === expected.campaign_id &&
          current.stage_key === expected.stage_key,
        "CAMPAIGN_CHECK_IDENTITY",
        "Check operation was superseded",
      );
      ensure(
        current.custody.state !== "retired",
        "CAMPAIGN_CHECK_TERMINAL",
        "Check operation is already terminal",
      );
      const patch = change(current);
      const custody = Schema.decodeSync(CampaignCheckCustody)({
        ...current.custody,
        ...patch.custody,
        ...(current.custody.stop_requested ? { stop_requested: true } : {}),
        ...(current.custody.invalidated ? { invalidated: true } : {}),
      });
      const states = ["prepared", "provisioning", "active", "retired"];
      ensure(
        states.indexOf(custody.state) >= states.indexOf(current.custody.state),
        "CAMPAIGN_CHECK_IDENTITY",
        "Native custody cannot move backward",
      );
      if (current.custody.actor)
        ensure(
          canonicalJSON(custody.actor) === canonicalJSON(current.custody.actor),
          "CAMPAIGN_CHECK_IDENTITY",
          "Captured check actor cannot be replaced",
        );
      if (current.custody.composite)
        ensure(
          canonicalJSON(custody.composite) === canonicalJSON(current.custody.composite),
          "CAMPAIGN_CHECK_IDENTITY",
          "Captured composite cannot be replaced",
        );
      if (custody.actor)
        ensure(
          custody.composite &&
            custody.actor.name === actorName(campaignTaskIdentity({ ...current, custody })) &&
            custody.actor.ax.installation_uid === custody.environment.installation_uid &&
            custody.actor.ax.atespace === custody.environment.atespace,
          "CAMPAIGN_CHECK_IDENTITY",
          "Actor receipt belongs to another native operation",
        );
      const result = patch.result
        ? Schema.decodeSync(CampaignCheckResult)(patch.result)
        : current.result;
      if (result) {
        ensure(
          custody.actor &&
            custody.composite &&
            result.head === custody.composite.head &&
            canonicalJSON(result.actor) === canonicalJSON(custody.actor),
          "CAMPAIGN_CHECK_IDENTITY",
          "Command results belong to another actor or source",
        );
        ensure(
          result.results.length <=
            this.stage(current.campaign_id, current.stage_key).oracle.commands.length,
          "CAMPAIGN_CHECK_IDENTITY",
          "Unexpected command results",
        );
        if (current.result)
          ensure(
            current.result.results.every(
              (r, index) => canonicalJSON(result.results[index]) === canonicalJSON(r),
            ),
            "CAMPAIGN_CHECK_IDENTITY",
            "Retained command results cannot change",
          );
      }
      this.db
        .prepare("UPDATE campaign_checks SET custody_json=?,result_json=? WHERE operation_id=?")
        .run(canonicalJSON(custody), result ? canonicalJSON(result) : null, current.operation_id);
      this.event(current.campaign_id, "check-observed", {
        operation: current.operation_id,
        state: custody.state,
        commands: result?.results.length ?? 0,
        stop_requested: custody.stop_requested === true,
        error: custody.error ?? null,
      });
      return this.readCheck(current.operation_id);
    });
  }
  accept(expected: CampaignCheckRecord, freshHash: ContentHash) {
    return this.mutate(() => {
      const check = this.readCheck(expected.operation_id);
      const stage = this.stage(check.campaign_id, check.stage_key);
      const latest = Number(
        this.db
          .prepare(
            "SELECT MAX(generation) AS generation FROM campaign_checks WHERE campaign_id=? AND stage_key=?",
          )
          .get(check.campaign_id, check.stage_key)!.generation,
      );
      const previousAcceptance = this.db
        .prepare(
          "SELECT 1 FROM campaign_events WHERE campaign_id=? AND kind='stage-accepted' AND json_extract(detail_json,'$.operation')=? LIMIT 1",
        )
        .get(check.campaign_id, check.operation_id);
      const currentAcceptance = this.db
        .prepare(
          "SELECT accepted_operation_id FROM campaign_stages WHERE campaign_id=? AND stage_key=?",
        )
        .get(check.campaign_id, check.stage_key);
      ensure(
        !previousAcceptance || currentAcceptance?.accepted_operation_id === check.operation_id,
        "CAMPAIGN_STALE",
        "An invalidated historical check cannot grant authority again; request a fresh independent check",
      );
      ensure(
        check.input_hash === expected.input_hash &&
          check.input_hash === freshHash &&
          check.generation === latest &&
          check.custody.state === "retired" &&
          !check.custody.error &&
          !check.custody.stop_requested &&
          !check.custody.invalidated &&
          check.result &&
          check.result.results.length === stage.oracle.commands.length &&
          check.result.results.every(
            (r) => r.exit === 0 && !r.mutated && !r.overflow && !r.timed_out,
          ),
        "CAMPAIGN_CHECK_INCOMPLETE",
        "Only the current successful command operation with confirmed retirement can release a stage",
      );
      this.db
        .prepare(
          "UPDATE campaign_stages SET accepted_operation_id=? WHERE campaign_id=? AND stage_key=?",
        )
        .run(check.operation_id, check.campaign_id, check.stage_key);
      this.event(check.campaign_id, "stage-accepted", {
        operation: check.operation_id,
        stage: check.stage_key,
        input_hash: check.input_hash,
      });
      return check;
    });
  }
  invalidate(id: CampaignId, stage: string, code: string) {
    return this.mutate(() => {
      const row = this.db
        .prepare(
          "SELECT accepted_operation_id FROM campaign_stages WHERE campaign_id=? AND stage_key=?",
        )
        .get(id, stage);
      if (!row?.accepted_operation_id) return;
      this.db
        .prepare(
          "UPDATE campaign_stages SET accepted_operation_id=NULL WHERE campaign_id=? AND stage_key=?",
        )
        .run(id, stage);
      this.event(id, "checkpoint-stale", {
        stage,
        operation: row.accepted_operation_id,
        code: code.slice(0, 128),
      });
    });
  }
  reject(expected: CampaignCheckRecord, code: string) {
    return this.mutate(() => {
      const current = this.readCheck(expected.operation_id);
      ensure(
        current.input_hash === expected.input_hash && current.generation === expected.generation,
        "CAMPAIGN_CHECK_IDENTITY",
        "Check rejection belongs to another operation",
      );
      this.db
        .prepare("UPDATE campaign_checks SET custody_json=? WHERE operation_id=?")
        .run(
          canonicalJSON({ ...current.custody, invalidated: true, error: code.slice(0, 128) }),
          current.operation_id,
        );
      this.db
        .prepare(
          "UPDATE campaign_stages SET accepted_operation_id=NULL WHERE campaign_id=? AND stage_key=? AND accepted_operation_id=?",
        )
        .run(current.campaign_id, current.stage_key, current.operation_id);
      this.event(current.campaign_id, "check-invalidated", {
        operation: current.operation_id,
        code: code.slice(0, 128),
      });
    });
  }
  requestStop(operation: OperationId) {
    return this.mutate(() => {
      const check = this.readCheck(operation);
      if (check.custody.state === "retired") return check;
      this.db
        .prepare("UPDATE campaign_checks SET custody_json=? WHERE operation_id=?")
        .run(canonicalJSON({ ...check.custody, stop_requested: true }), operation);
      this.event(check.campaign_id, "check-stop-requested", { operation });
      return this.readCheck(operation);
    });
  }
  pending() {
    return sqlEffect(() =>
      this.db
        .prepare(
          "SELECT operation_id FROM campaign_checks c WHERE json_extract(custody_json,'$.state')<>'retired' OR (result_json IS NOT NULL AND json_extract(custody_json,'$.error') IS NULL AND json_extract(custody_json,'$.stop_requested') IS NULL AND NOT EXISTS (SELECT 1 FROM campaign_events e WHERE e.campaign_id=c.campaign_id AND e.kind='stage-accepted' AND json_extract(e.detail_json,'$.operation')=c.operation_id)) ORDER BY rowid LIMIT 32",
        )
        .all()
        .map((row) => OperationId.make(String(row.operation_id))),
    );
  }
  private readCheck(operation: OperationId) {
    const row = this.db
      .prepare("SELECT * FROM campaign_checks WHERE operation_id=?")
      .get(operation);
    ensure(row, "CAMPAIGN_CHECK_MISSING", "Campaign check is unavailable in this controller");
    const check = Schema.decodeUnknownSync(CampaignCheckRecord, { reportInput: false })({
      ...row,
      input: Schema.decodeSync(Schema.fromJsonString(CheckpointInput), { reportInput: false })(
        String(row.input_json),
      ),
      custody: Schema.decodeSync(Schema.fromJsonString(CampaignCheckCustody), {
        reportInput: false,
      })(String(row.custody_json)),
      ...(row.result_json !== null
        ? {
            result: Schema.decodeSync(Schema.fromJsonString(CampaignCheckResult), {
              reportInput: false,
            })(String(row.result_json)),
          }
        : {}),
    });
    ensure(
      check.input_hash === sha256(canonicalJSON(check.input)) &&
        check.input.campaign_id === check.campaign_id &&
        check.input.stage_key === check.stage_key,
      "CAMPAIGN_CHECK_IDENTITY",
      "Retained check input identity is invalid",
    );
    const definition = this.db
      .prepare("SELECT request_input FROM campaigns WHERE id=?")
      .get(check.campaign_id);
    const stage = this.stage(check.campaign_id, check.stage_key);
    ensure(
      definition &&
        check.input.definition_digest === sha256(String(definition.request_input)) &&
        check.input.oracle_digest === oracleDigest(stage.oracle),
      "CAMPAIGN_CHECK_IDENTITY",
      "Retained check differs from its frozen campaign or oracle",
    );
    const custody = check.custody;
    ensure(
      !custody.composite || custody.composite.directory === custody.artifact_path,
      "CAMPAIGN_CHECK_IDENTITY",
      "Retained compatibility artifact belongs to another operation",
    );
    if (custody.actor)
      ensure(
        custody.composite &&
          custody.actor.name === actorName(campaignTaskIdentity(check)) &&
          custody.actor.ax.installation_uid === custody.environment.installation_uid &&
          custody.actor.ax.atespace === custody.environment.atespace,
        "CAMPAIGN_CHECK_IDENTITY",
        "Retained actor differs from its native creation identity",
      );
    if (custody.state === "active")
      ensure(
        custody.actor,
        "CAMPAIGN_CHECK_IDENTITY",
        "Active custody has no captured actor receipt",
      );
    if (check.result)
      ensure(
        custody.actor &&
          custody.composite &&
          canonicalJSON(check.result.actor) === canonicalJSON(custody.actor) &&
          check.result.head === custody.composite.head &&
          check.result.results.length <= stage.oracle.commands.length,
        "CAMPAIGN_CHECK_IDENTITY",
        "Retained command evidence belongs to another actor or source",
      );
    return check;
  }
  get(operation: OperationId) {
    return sqlEffect(() => this.readCheck(operation));
  }
  history(id: CampaignId, stage: string) {
    return sqlEffect(() =>
      this.db
        .prepare(
          "SELECT operation_id FROM campaign_checks WHERE campaign_id=? AND stage_key=? ORDER BY generation DESC LIMIT 8",
        )
        .all(id, stage)
        .map((row) => this.readCheck(OperationId.make(String(row.operation_id)))),
    );
  }
  accepted(id: CampaignId, stage: string) {
    return sqlEffect(() =>
      runTransaction(
        this.db,
        () => {
          const row = this.db
            .prepare(
              "SELECT accepted_operation_id FROM campaign_stages WHERE campaign_id=? AND stage_key=?",
            )
            .get(id, stage);
          return row?.accepted_operation_id
            ? this.readCheck(OperationId.make(String(row.accepted_operation_id)))
            : undefined;
        },
        false,
      ),
    );
  }
}
