import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type { IdeaReference } from "@abracode/contracts/visibility/thoughts";
import { WorkspaceApi } from "./data.ts";
import { RequestState } from "./request-state.tsx";

export function ThoughtSource({
  reference,
  excerpt,
}: {
  reference: IdeaReference;
  excerpt?: string;
}) {
  const [preview, setPreview] = useState(false);
  return (
    <article className="thought-source">
      <strong>{reference.name}</strong>
      {excerpt && (
        <>
          <h4>Accepted excerpt</h4>
          <blockquote>{excerpt}</blockquote>
        </>
      )}
      <Link to="/ideas" search={{ collection: { idea: reference } }}>
        Open idea
      </Link>
      <details onToggle={(event) => setPreview(event.currentTarget.open)}>
        <summary>Idea preview</summary>
        {preview && (
          <RequestState
            query={WorkspaceApi.query("work", "thoughtDetail", {
              query: reference,
              timeToLive: "0 seconds",
            })}
          >
            {(item) => (
              <>
                <time dateTime={item.created_at}>
                  {new Date(item.created_at).toLocaleDateString()}
                </time>
                <p>{item.snippet}</p>
                <small>{item.tags.map((tag) => "#" + tag).join(" ")}</small>
              </>
            )}
          </RequestState>
        )}
      </details>
    </article>
  );
}
