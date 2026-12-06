import { createServer } from "node:https";
import { readFileSync } from "node:fs";

// Fixed tool calls, not autonomous model evidence. This server belongs only to a disposable installation.
const sources = JSON.parse(readFileSync("/fixture/sources.json", "utf8"));
const predecessors = { A1: "A0", A2: "A1", S1: "S0", C1: "C0" };
const counts = { requests: 0, apply: 0, review: 0, explore: 0, denied: 0 };
createServer(
  { key: readFileSync("/tls/tls.key"), cert: readFileSync("/tls/tls.crt") },
  async (req, res) => {
    const json = (status, value) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(value));
    };
    if (req.method === "GET") return json(200, { fixture: true, counts });
    try {
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (Buffer.byteLength(body) > 2 * 1048576) throw Error("request limit");
      }
      if (++counts.requests > 1024) throw Error("request count limit");
      const input = JSON.parse(body);
      const messages = input.messages ?? [];
      const position = messages.findLastIndex(
        (m) =>
          m.role === "user" &&
          typeof m.content === "string" &&
          /You are the AbraCode (explore|apply|review) for issue/.test(m.content),
      );
      if (position < 0) throw Error("no fixture assignment");
      const user = messages[position].content;
      const version = /mission-fixture-version:(A1|A2|S1|C1)/.exec(user)?.[1];
      const role = /You are the AbraCode (explore|apply|review)/.exec(user)?.[1];
      const decision = user.includes("mission-fixture-decision:E2") && role === "explore";
      if ((!version && !decision) || !role || input.model !== "native")
        throw Error("unselected fixture");
      counts[role]++;
      const candidate =
        user.includes("controlled-negative-submission") && version === "S1"
          ? sources.Sbad
          : sources[version];
      const used = new Set(
        messages
          .slice(position)
          .filter((m) => m.role === "assistant")
          .flatMap((m) => m.tool_calls ?? [])
          .map((c) => c.function.arguments),
      );
      const calls = decision
        ? [
            {
              name: "abra_worker_question",
              args: {
                key: "compatibility-policy",
                generation: Number(/Control generation: (\d+)/.exec(user)[1]),
                scope: "API identity compatibility policy",
                owner: "user",
                question:
                  "How long must userId remain supported while clients migrate to accountId? This policy is unspecified and requires a human decision.",
              },
            },
            {
              name: "abra_worker_wait",
              args: {
                key: "await-compatibility-policy",
                generation: Number(/Control generation: (\d+)/.exec(user)[1]),
                kind: "user",
                reference: "compatibility-policy",
                condition: "The compatibility policy has an explicit human answer",
                owner: "user",
                expires_in_ms: 600000,
              },
            },
          ]
        : role === "apply"
          ? [
              { name: "read", args: { path: "index.mjs" } },
              {
                name: (input.tools ?? []).some((t) => t.function?.name === "write")
                  ? "write"
                  : "patch",
                args: (input.tools ?? []).some((t) => t.function?.name === "write")
                  ? { path: "index.mjs", content: candidate }
                  : {
                      patchText: `*** Begin Patch\n*** Update File: index.mjs\n@@\n-${sources[predecessors[version]].trim()}\n+${candidate.trim()}\n*** End Patch`,
                    },
              },
              { name: "shell", args: { command: "node --check index.mjs" } },
              {
                name: "abra_worker_progress",
                args: {
                  generation: Number(/Control generation: (\d+)/.exec(user)[1]),
                  summary: `Applied frozen fixture ${version}; node syntax check executed. Independent controller and compatibility checks remain authoritative.`,
                },
              },
            ]
          : [
              { name: "skill", args: { id: "abra-open-code-review-delegate" } },
              { name: "abra_review_changes", args: { offset: 0 } },
              { name: "read", args: { path: "index.mjs" } },
              {
                name: "abra_review_report",
                args: {
                  passed: true,
                  findings: `Fixed-provider Review examined index.mjs for the declared ${version} fixture. Native independent checks and external compatibility oracle decide acceptance.`,
                  scope_status: "in_scope",
                },
              },
            ];
      const next = calls.find((c) => !used.has(JSON.stringify(c.args)));
      if (next && !(input.tools ?? []).some((t) => t.function?.name === next.name))
        throw Error("required fixture tool absent: " + next.name);
      const message = next
        ? {
            role: "assistant",
            content: null,
            tool_calls: [
              {
                id: `mission_${role}_${version}_${calls.indexOf(next)}`,
                type: "function",
                function: { name: next.name, arguments: JSON.stringify(next.args) },
              },
            ],
          }
        : { role: "assistant", content: "Fixed-provider orchestration turn complete." };
      const finish = next ? "tool_calls" : "stop";
      if (!input.stream)
        return json(200, {
          id: "mission-fixture",
          object: "chat.completion",
          model: input.model,
          choices: [{ index: 0, message, finish_reason: finish }],
        });
      res.writeHead(200, { "content-type": "text/event-stream" });
      const delta = next
        ? { role: "assistant", tool_calls: [{ index: 0, ...message.tool_calls[0] }] }
        : message;
      for (const [part, reason] of [
        [delta, null],
        [{}, finish],
      ])
        res.write(
          "data: " +
            JSON.stringify({
              id: "mission-fixture",
              object: "chat.completion.chunk",
              model: input.model,
              choices: [{ index: 0, delta: part, finish_reason: reason }],
            }) +
            "\n\n",
        );
      res.end("data: [DONE]\n\n");
    } catch (error) {
      counts.denied++;
      json(403, { error: { message: String(error.message).slice(0, 128) } });
    }
  },
).listen(8443, "0.0.0.0");
