import { createServer } from "node:https";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

// Fixed tool calls, not autonomous model evidence. This server belongs only to a disposable installation.
const sources = JSON.parse(readFileSync("/fixture/sources.json", "utf8"));
const predecessors = { A1: "A0", A2: "A1", S1: "S0", C1: "C0" };
const counts = { requests: 0, apply: 0, review: 0, explore: 0, denied: 0 };
const reader = "qualification-reader";
const question = "Read reference.txt and give its exact finding for this one question.";
let holdReader = false;
const messageText = (content) =>
  Array.isArray(content)
    ? content
        .filter((part) => part.type === "text")
        .map((part) => part.text)
        .join("\n")
    : typeof content === "string"
      ? content
      : "";

function respond(res, input, next, content) {
  const message = next
    ? {
        role: "assistant",
        content: null,
        tool_calls: [
          {
            id: next.id,
            type: "function",
            function: { name: next.name, arguments: JSON.stringify(next.args) },
          },
        ],
      }
    : { role: "assistant", content };
  const finish = next ? "tool_calls" : "stop";
  const envelope = { id: "mission-fixture", model: input.model };
  if (!input.stream) {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        ...envelope,
        object: "chat.completion",
        choices: [{ index: 0, message, finish_reason: finish }],
      }),
    );
    return;
  }
  res.writeHead(200, { "content-type": "text/event-stream" });
  const delta = next
    ? { role: "assistant", tool_calls: [{ index: 0, ...message.tool_calls[0] }] }
    : message;
  for (const [part, reason] of [
    [delta, null],
    [{}, finish],
  ]) {
    const data = {
      ...envelope,
      object: "chat.completion.chunk",
      choices: [{ index: 0, delta: part, finish_reason: reason }],
    };
    res.write("data: " + JSON.stringify(data) + "\n\n");
  }
  res.end("data: [DONE]\n\n");
}

async function delegatedResearch(input, res, parent) {
  const messages = input.messages;
  const tools = (input.tools ?? [])
    .map((tool) => tool.function?.name)
    // The native skill loader is advertised, but the actor's explicit grant still rejects it.
    .filter((name) => name && name !== "skill");
  const used = new Set(
    messages.flatMap((message) => message.tool_calls ?? []).map((call) => call.function.name),
  );
  const answer = /child-finding-[0-9a-f]{24}/;
  if (!parent) {
    if (!tools.includes("read") || tools.some((tool) => tool !== "read"))
      throw Error("The delegated reader must have read as its only tool: " + tools.join(","));
    if (holdReader) {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.flushHeaders();
      res.on("close", () => {
        counts.delegated_child_cancelled = (counts.delegated_child_cancelled ?? 0) + 1;
      });
      return;
    }
    const finding = messages
      .filter((message) => message.role === "tool")
      .map((message) => JSON.stringify(message.content))
      .join("\n")
      .match(answer)?.[0];
    if (finding) {
      counts.delegated_reader_finding = (counts.delegated_reader_finding ?? 0) + 1;
      return respond(res, input, undefined, finding);
    }
    if (used.has("read")) throw Error("The child could not read its scoped finding");
    // Let the acceptance runner observe the exact running native job.
    await delay(5000, undefined, { ref: false });
    return respond(res, input, {
      id: "fixture_child_read",
      name: "read",
      args: { path: "/workspace/reference.txt" },
    });
  }
  if (
    !tools.includes("subagent") ||
    !tools.includes("abra_research_report") ||
    tools.some((tool) => tool !== "subagent" && tool !== "abra_research_report")
  )
    throw Error(
      "The disposable parent grant must be limited to delegation and reporting: " + tools.join(","),
    );
  // The parent has no read tool and the task text never contains the finding.
  const result = JSON.stringify(messages).match(answer)?.[0];
  if (result && !used.has("abra_research_report")) {
    counts.delegated_parent_report = (counts.delegated_parent_report ?? 0) + 1;
    return respond(res, input, {
      id: "fixture_parent_report",
      name: "abra_research_report",
      args: {
        report_id: "managed-child-finding",
        generation: Number(/Control generation: (\d+)/.exec(parent)[1]),
        conclusions: "The native qualification reader reported " + result,
        findings: [
          {
            finding: result,
            evidence: [
              {
                base: /Base commit: ([a-f0-9]+)\./.exec(parent)[1],
                path: "reference.txt",
                line: 1,
              },
            ],
          },
        ],
        acceptance: [
          {
            criterion: "Recover the child-only finding",
            met: true,
            evidence: "Native result from the scoped qualification reader",
          },
        ],
        limitations: ["One read-only native subquestion"],
      },
    });
  }
  if (used.has("subagent"))
    return respond(res, input, undefined, "Waiting for the scoped reader's result.");
  holdReader = parent.includes("QUALIFICATION_HOLD");
  return respond(res, input, {
    id: "fixture_parent_subagent",
    name: "subagent",
    args: { agent: reader, description: "Inspect one reference file", prompt: question },
  });
}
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
      const userMessages = messages
        .filter((message) => message.role === "user")
        .map((message) => messageText(message.content));
      const parent = userMessages.find((message) =>
        message.includes("managed-research-delegation-grant"),
      );
      if (parent || userMessages.some((message) => message.includes(question)))
        return await delegatedResearch(input, res, parent);
      const position = messages.findLastIndex(
        (m) =>
          m.role === "user" &&
          typeof m.content === "string" &&
          /You are the AbraCode (explore|apply|review|research) for issue/.test(m.content),
      );
      if (position < 0) throw Error("no fixture assignment");
      const user = messages[position].content;
      const version = /mission-fixture-version:(A1|A2|S1|C1)/.exec(user)?.[1];
      const role = /You are the AbraCode (explore|apply|review|research)/.exec(user)?.[1];
      const decision = user.includes("mission-fixture-decision:E2") && role === "explore";
      const research = role === "research" && user.includes("managed-research-delegation-probe");
      if ((!version && !decision && !research) || !role || input.model !== "native")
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
      const capabilities = new Set((input.tools ?? []).map((tool) => tool.function?.name));
      if (research && (capabilities.has("subagent") || capabilities.has("task")))
        throw Error("Research unexpectedly advertised delegated execution");
      const calls = research
        ? [
            { name: "read", args: { path: "source.txt" } },
            {
              name: "abra_research_report",
              args: {
                report_id: "managed-delegation-evidence",
                generation: Number(/Control generation: (\d+)/.exec(user)[1]),
                conclusions:
                  "Managed Research completed directly. The pinned actor did not advertise a native subagent capability.",
                findings: [
                  {
                    finding: "Read the assigned source sample",
                    evidence: [
                      {
                        base: /Base commit: ([a-f0-9]+)\./.exec(user)[1],
                        path: "source.txt",
                        line: 1,
                      },
                    ],
                  },
                ],
                acceptance: [
                  {
                    criterion: "Describe the assigned source file",
                    met: true,
                    evidence: "Read source.txt",
                  },
                ],
                limitations: ["No managed native descendant was admitted"],
              },
            },
          ]
        : decision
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
      respond(
        res,
        input,
        next && { ...next, id: `mission_${role}_${version}_${calls.indexOf(next)}` },
        "Fixed-provider orchestration turn complete.",
      );
    } catch (error) {
      counts.denied++;
      const message = String(error.message).slice(0, 128);
      console.warn("Fixture refused a request:", message);
      json(403, { error: { message } });
    }
  },
).listen(8443, "0.0.0.0");
