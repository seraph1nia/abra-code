import http from "node:http";
const parser = "export const parse = value => Number(value.trim());\n";
http
  .createServer(async (req, res) => {
    if (req.method !== "POST" || req.url !== "/v1/chat/completions")
      return res.writeHead(404).end();
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const { messages, tools, model } = JSON.parse(Buffer.concat(chunks));
    const prompt = messages
      .filter((m) => m.role === "user")
      .map((m) => JSON.stringify(m.content))
      .join(" ");
    if (!prompt.includes("Sandbox parser journey")) return res.writeHead(400).end();
    const pause = prompt.includes("pause fixture");
    const generation = Number(/Control generation: (\d+)/.exec(prompt)?.[1]);
    const count = messages.filter((m) => m.role === "tool").length;
    const names = tools.map((t) => t.function.name);
    const denied = !names.some((n) =>
      ["abra_work_finish", "abra_project_onboard", "abra_work_approve"].includes(n),
    );
    if (!denied) return res.writeHead(400).end();
    const call =
      count === 0
        ? {
            name: "abra_worker_progress",
            args: { generation, summary: "Reproduced parser bug in the actor" },
          }
        : count === 1
          ? {
              name: "shell",
              args: {
                command: pause
                  ? "sleep 120"
                  : "printf %s " +
                    JSON.stringify(Buffer.from(parser).toString("base64")) +
                    " | base64 -d > parser.mjs",
                description: "Correct numeric parsing",
              },
            }
          : undefined;
    console.log(
      JSON.stringify({
        pause,
        first: !pause && count === 0,
        edit: !pause && count === 1,
        denied,
        call: call?.name,
      }),
    );
    const delta = call
      ? {
          role: "assistant",
          tool_calls: [
            {
              index: 0,
              id: "parser_" + count,
              type: "function",
              function: { name: call.name, arguments: JSON.stringify(call.args) },
            },
          ],
        }
      : { role: "assistant", content: "Parser fix complete" };
    res.writeHead(200, { "content-type": "text/event-stream" });
    for (const choice of [
      { index: 0, delta, finish_reason: null },
      { index: 0, delta: {}, finish_reason: call ? "tool_calls" : "stop" },
    ])
      res.write(
        "data: " +
          JSON.stringify({
            id: "parser",
            object: "chat.completion.chunk",
            created: 1,
            model,
            choices: [choice],
          }) +
          "\n\n",
      );
    res.end("data: [DONE]\n\n");
  })
  .listen(8080);
