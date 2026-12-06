import { PaginationBar } from "./pagination-bar.tsx";
import { RememberThought } from "./remember-thought.tsx";
import { RunCommand, composerCommands } from "./workspace-commands.ts";
import { useContext, useState } from "react";

import { ArrowLeft, Plus } from "@abracode/presentation/icons";
import { EvidenceDisclosure, SectionCard, StatusBadge } from "@abracode/presentation/cockpit";
import { Button } from "@abracode/presentation/ui/button";
import { Input } from "@abracode/presentation/ui/input";
import { taskSearch, type CollectionState } from "./navigation.ts";
import type { ThoughtQuery, IdeaReference } from "@abracode/contracts/visibility/thoughts";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { WorkspaceApi } from "./data.ts";
import { RequestState } from "./request-state.tsx";

export function Thoughts({ discuss }: { discuss: (ref: IdeaReference) => void }) {
  const { collection } = useSearch({ from: "__root__" });
  return (
    <ThoughtView
      key={JSON.stringify([collection?.ideaQuery, collection?.idea])}
      discuss={discuss}
      collection={collection}
    />
  );
}
function ThoughtView({
  discuss,
  collection,
}: {
  discuss: (ref: IdeaReference) => void;
  collection?: CollectionState;
}) {
  const runCommand = useContext(RunCommand);
  const navigate = useNavigate();
  const [used, setUsed] = useState(false);
  const [offset, setOffset] = useState(0);
  const query = collection?.ideaQuery ?? {};
  const selected = collection?.idea;
  const [filters, setFilters] = useState<ThoughtQuery>(query);
  const cursors = collection?.previousCursors ?? [];
  const setQuery = (ideaQuery: ThoughtQuery, previousCursors: readonly string[] = []) =>
    void navigate({ to: "/ideas", search: { collection: { ideaQuery, previousCursors } } });
  const setSelected = (idea?: IdeaReference) =>
    void navigate({
      to: "/ideas",
      search: { collection: { ...collection, ideaQuery: query, idea } },
    });
  const list = WorkspaceApi.query("work", "thoughtList", {
    query,
    timeToLive: "0 seconds",
  });

  return (
    <section aria-label="Workspace ideas" className="collection-work">
      <div className="hub-header">
        <h2>Ideas</h2>
        <Button variant="outline" size="sm" onClick={() => runCommand(composerCommands[1])}>
          <Plus aria-hidden="true" />
          Save an idea
        </Button>
      </div>
      {selected ? (
        <div className="inspector-stack">
          <div className="plan-toolbar">
            <Button variant="outline" size="sm" onClick={() => setSelected(undefined)}>
              <ArrowLeft aria-hidden="true" /> Back to results
            </Button>
          </div>
          <RequestState
            showRefresh={false}
            query={WorkspaceApi.query("work", "thoughtDetail", {
              query: selected,
              timeToLive: "0 seconds",
            })}
          >
            {(item) => (
              <SectionCard
                title={
                  <time dateTime={item.created_at}>
                    {new Date(item.created_at).toLocaleString()}
                  </time>
                }
              >
                <p className="prose whitespace-pre-wrap break-words">{item.content}</p>
                <div className="button-row">
                  <Button size="sm" onClick={() => discuss(item.reference)}>
                    Ask Abra about this
                  </Button>
                  <RememberThought key={JSON.stringify(item.reference)} item={item} />
                </div>
                <EvidenceDisclosure
                  key={item.reference.name}
                  summary="Used in work"
                  open={used}
                  onToggle={setUsed}
                >
                  {used && (
                    <RequestState
                      showRefresh={false}
                      query={WorkspaceApi.query("work", "thoughtWork", {
                        query: { ...item.reference, offset },
                        timeToLive: "0 seconds",
                      })}
                    >
                      {(page) => (
                        <>
                          {!page.entries.length && (
                            <p className="muted">No accepted work references on this page.</p>
                          )}
                          {page.entries.map((row) => (
                            <div key={row.id} className="thought-work-row">
                              <Button
                                variant="link"
                                size="sm"
                                onClick={() =>
                                  void navigate({
                                    to: "/ideas",
                                    search: { collection, ...taskSearch(row.id) },
                                  })
                                }
                              >
                                {row.title}
                              </Button>
                              <StatusBadge
                                tone={
                                  row.wording_hash === item.reference.wording_hash
                                    ? "success"
                                    : "attention"
                                }
                              >
                                {row.wording_hash === item.reference.wording_hash
                                  ? "Current wording"
                                  : "Earlier wording"}
                              </StatusBadge>
                              <code>{row.wording_hash.slice(0, 12)}</code>
                            </div>
                          ))}
                          {(offset > 0 || page.next_offset !== undefined) && (
                            <PaginationBar
                              label="Linked work pages"
                              previousLabel="Previous work"
                              nextLabel="More work"
                              previous={
                                offset ? () => setOffset(Math.max(0, offset - 20)) : undefined
                              }
                              next={
                                page.next_offset === undefined
                                  ? undefined
                                  : () => setOffset(page.next_offset!)
                              }
                            />
                          )}
                        </>
                      )}
                    </RequestState>
                  )}
                </EvidenceDisclosure>
              </SectionCard>
            )}
          </RequestState>
        </div>
      ) : (
        <>
          <SectionCard>
            <form
              className="filter-grid"
              onSubmit={(event) => {
                event.preventDefault();
                setQuery({ ...filters, cursor: undefined });
              }}
            >
              <Input
                aria-label="Idea text"
                placeholder="Search your ideas…"
                maxLength={512}
                value={filters.text ?? ""}
                onChange={(e) => setFilters({ ...filters, text: e.target.value })}
              />
              <Input
                aria-label="Idea tag"
                placeholder="Tag"
                maxLength={256}
                value={filters.tag ?? ""}
                onChange={(e) => setFilters({ ...filters, tag: e.target.value })}
              />
              <label htmlFor="thoughts-from" className="date-field">
                <span className="muted">From (UTC)</span>
                <Input
                  id="thoughts-from"
                  type="date"
                  value={filters.from ?? ""}
                  onChange={(e) => setFilters({ ...filters, from: e.target.value || undefined })}
                />
              </label>
              <label htmlFor="thoughts-until" className="date-field">
                <span className="muted">Before (UTC)</span>
                <Input
                  id="thoughts-until"
                  type="date"
                  value={filters.until ?? ""}
                  onChange={(e) => setFilters({ ...filters, until: e.target.value || undefined })}
                />
              </label>
              <div className="filter-submit">
                <Button type="submit" variant="outline" size="sm">
                  Search ideas
                </Button>
              </div>
            </form>
          </SectionCard>
          <RequestState showRefresh={false} query={list}>
            {(page) => (
              <>
                {page.entries.length === 0 && <p className="empty-note">No matching ideas.</p>}
                {page.entries.length > 0 && (
                  <ul className="work-list list-group thought-list">
                    {page.entries.map((row) => (
                      <li key={row.reference.name}>
                        <Button
                          variant="ghost"
                          className="list-row h-auto w-full whitespace-normal text-left"
                          onClick={() => setSelected(row.reference)}
                        >
                          <div className="list-row-main">
                            <span className="list-row-title">{row.snippet}</span>
                            <small className="list-row-sub">
                              {new Date(row.created_at).toLocaleString()}
                              {row.tags.length > 0 &&
                                ` · ${row.tags.map((t) => "#" + t).join(" ")}`}
                            </small>
                          </div>
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
                {(query.cursor || page.next_cursor) && (
                  <PaginationBar
                    label="Idea pages"
                    previous={
                      query.cursor
                        ? () =>
                            setQuery(
                              { ...query, cursor: cursors.at(-1) || undefined },
                              cursors.slice(0, -1),
                            )
                        : undefined
                    }
                    next={
                      page.next_cursor
                        ? () =>
                            setQuery(
                              { ...query, cursor: page.next_cursor },
                              [...cursors, query.cursor ?? ""].slice(-32),
                            )
                        : undefined
                    }
                  />
                )}
              </>
            )}
          </RequestState>
        </>
      )}
    </section>
  );
}
