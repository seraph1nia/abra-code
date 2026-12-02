import { useState } from "react";
import { Button } from "@abracode/presentation/ui/button";
import { RequestState } from "../request-state.tsx";
import { queries } from "../work-data.ts";

export function PreviewPanel({ issue }: { issue: string }) {
  const [revision, setRevision] = useState(0);
  return (
    <RequestState query={queries.preview(issue)}>
      {(preview) => (
        <section className="app-preview" aria-label="Application preview">
          <output>{preview.message}</output>
          {preview.url && (
            <>
              <div className="flex gap-2 mb-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setRevision((value) => value + 1)}
                >
                  Reload app
                </Button>
                <a
                  className="underline"
                  href={
                    new URL(preview.url).hostname.endsWith(".abra.localhost")
                      ? "/api/preview/frame?open=1&issue_id=" + encodeURIComponent(issue)
                      : preview.url
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open in browser
                </a>
              </div>
              <p className="text-sm text-muted-foreground mb-3">
                If the app cannot be embedded, open it in your browser. Preview does not start or
                resume work.
              </p>
              <iframe
                key={revision}
                title="Application preview"
                sandbox="allow-scripts allow-forms allow-same-origin"
                src={"/api/preview/frame?issue_id=" + encodeURIComponent(issue)}
                className="w-full min-h-[65vh] border rounded"
              />
            </>
          )}
        </section>
      )}
    </RequestState>
  );
}
