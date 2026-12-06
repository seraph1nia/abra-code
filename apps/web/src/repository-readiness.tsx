import { useState } from "react";
import { NativeSelect } from "@abracode/presentation/ui/native-select";
import type { RepositoryId } from "@abracode/contracts/identities";
import { PolicySchema } from "@abracode/contracts/primitives";
import { WorkspaceApi } from "./data.ts";
import { RequestState } from "./request-state.tsx";

export function RepositoryReadiness({ repository }: { repository: RepositoryId }) {
  const [open, setOpen] = useState(false);
  const [workflow, setWorkflow] = useState<typeof PolicySchema.Type>("lightweight-fix");
  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Check repository readiness</summary>
      {open && (
        <>
          <label>
            Workflow{" "}
            <NativeSelect
              aria-label="Workflow"
              value={workflow}
              onChange={(event) => {
                const value = PolicySchema.literals.find((item) => item === event.target.value);
                if (value) setWorkflow(value);
              }}
            >
              <option value="lightweight-fix">Lightweight fix</option>
              <option value="full-openspec">Full OpenSpec</option>
              <option value="research-only">Read-only investigation</option>
            </NativeSelect>
          </label>
          <RequestState
            query={WorkspaceApi.query("workspace", "repositoryReadiness", {
              query: { repository_id: repository, workflow },
              timeToLive: "0 seconds",
            })}
          >
            {(view) =>
              view.facts.length ? (
                <ul>
                  {view.facts.map((fact) => (
                    <li key={fact.prerequisite + fact.consequence}>
                      <strong>
                        {fact.prerequisite} · {fact.status}
                      </strong>
                      <p>{fact.consequence}</p>
                      <p>
                        {fact.owner} · {fact.next_action}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  Repository setup and capacity checks passed. Abra will check the task when it
                  starts.
                </p>
              )
            }
          </RequestState>
        </>
      )}
    </details>
  );
}
