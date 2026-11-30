import { useEffect, type ReactNode } from "react";
import { useAtomRefresh } from "@effect/atom-react";
import { SectionCard, StatusBadge, statusTone } from "@abracode/presentation/cockpit";
import { workerInventoryQuery } from "./data.ts";
import { RequestState } from "./request-state.tsx";

function InventoryRow({
  name,
  status,
  children,
}: {
  name: string;
  status: string;
  children: ReactNode;
}) {
  return (
    <li>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>{name}</strong>
        <StatusBadge tone={statusTone(status)} dot>
          {status.replaceAll("_", " ")}
        </StatusBadge>
      </div>
      <div className="muted">{children}</div>
    </li>
  );
}

export function WorkerSettings() {
  const refresh = useAtomRefresh(workerInventoryQuery);
  useEffect(() => {
    const refreshVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const timer = window.setInterval(refreshVisible, 30000);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [refresh]);
  return (
    <div className="settings-stack">
      <div className="settings-heading">
        <h1>Workers &amp; actors</h1>
        <StatusBadge>Read only</StatusBadge>
      </div>
      <RequestState query={workerInventoryQuery} keepPrevious>
        {({ observed_at, assignments, environments }) => (
          <div className="settings-stack">
            <p className="settings-count">
              Last checked{" "}
              <time dateTime={observed_at}>{new Date(observed_at).toLocaleString()}</time> ·
              Refreshes every 30 seconds
            </p>
            <SectionCard title="Worker assignments">
              {assignments.length ? (
                <ul className="settings-repositories">
                  {assignments.map((a) => (
                    <InventoryRow key={a.issue} name={a.issue} status={a.status}>
                      {a.repository} · {a.role} · {a.runtime}
                      {a.session && (
                        <div>
                          Session <code>{a.session}</code>
                        </div>
                      )}
                    </InventoryRow>
                  ))}
                </ul>
              ) : (
                <p className="settings-empty">No current worker assignments.</p>
              )}
            </SectionCard>
            {environments.length ? (
              environments.map((env) => (
                <SectionCard key={env.id} title={`Substrate · ${env.repositories.join(", ")}`}>
                  <div className="settings-stack">
                    <h4>Worker pods</h4>
                    {env.workers === null ? (
                      <p>Worker pod status is unavailable.</p>
                    ) : env.workers.length ? (
                      <ul className="settings-repositories">
                        {env.workers.map((w) => (
                          <InventoryRow key={w.name} name={w.name} status={w.status}>
                            Pool <code>{w.pool}</code>
                          </InventoryRow>
                        ))}
                      </ul>
                    ) : (
                      <p className="settings-empty">No worker pods in this environment.</p>
                    )}
                    <h4>Actors</h4>
                    {env.actors === null ? (
                      <p>Actor status is unavailable.</p>
                    ) : env.actors.length ? (
                      <ul className="settings-repositories">
                        {env.actors.map((a) => (
                          <InventoryRow key={a.uid} name={a.name} status={a.status}>
                            {a.issue && (
                              <div>
                                {a.issue} · {a.purpose}
                              </div>
                            )}
                            {a.worker ? (
                              <>
                                Worker pod <code>{a.worker}</code>
                              </>
                            ) : (
                              "No worker pod assigned"
                            )}
                          </InventoryRow>
                        ))}
                      </ul>
                    ) : (
                      <p className="settings-empty">No actors in this environment.</p>
                    )}
                  </div>
                </SectionCard>
              ))
            ) : (
              <SectionCard title="Substrate">
                <p className="settings-empty">No Substrate environments are configured.</p>
              </SectionCard>
            )}
          </div>
        )}
      </RequestState>
    </div>
  );
}
