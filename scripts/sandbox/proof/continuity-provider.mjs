import { createServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const host = process.env.FIXTURE_HOST;
if (!/^http:\/\/provider\.[a-z0-9-]+\.svc\.cluster\.local$/.test(host ?? ""))
  throw Error("A disposable provider Service is required");
const stateFile = process.env.FIXTURE_STATE;
const initial =
  stateFile && existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : {};
const starts = initial.starts ?? [],
  finishes = initial.finishes ?? [];
let released = initial.released ?? false;
const save = () => {
  if (stateFile) writeFileSync(stateFile, JSON.stringify({ starts, finishes, released }));
};
const program = `const {randomUUID}=await import('node:crypto');
const {appendFile}=await import('node:fs/promises');
const {setTimeout}=await import('node:timers/promises');
const token=randomUUID();
await fetch('${host}/started',{method:'POST',body:token});
while(true){try{if((await fetch('${host}/release')).status===200)break;}catch{}await setTimeout(250);}
await appendFile('candidate.txt',token+'\\n');
await fetch('${host}/finished',{method:'POST',body:token});
console.log('continuity-token='+token);`;
const command = "node --input-type=module -e '" + program.replaceAll("'", "'\\''") + "'";

const handler = async (req, res) => {
  if (
    (req.url === "/health" || req.url === "/v1/chat/completions") &&
    process.env.AX_PROBE_TOKEN &&
    req.headers.authorization !== "Bearer " + process.env.AX_PROBE_TOKEN
  ) {
    res.writeHead(401).end();
    return;
  }
  if (req.url === "/health") {
    res.writeHead(200).end();
    return;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks).toString();
  if (req.url === "/started" || req.url === "/finished") {
    (req.url === "/started" ? starts : finishes).push(body);
    save();
    res.writeHead(200).end();
    return;
  }
  if (req.url === "/state") {
    res
      .writeHead(200, { "content-type": "application/json" })
      .end(JSON.stringify({ starts, finishes, released }));
    return;
  }
  if (req.url === "/release") {
    if (req.method === "POST") {
      released = true;
      save();
    }
    res.writeHead(released ? 200 : 409).end();
    return;
  }
  if (req.url !== "/v1/chat/completions") {
    res.writeHead(404).end();
    return;
  }
  const { messages, tools, model } = JSON.parse(body);
  const assigned = messages.some(
    (m) => m.role === "user" && JSON.stringify(m.content).includes("Abra continuity fixture"),
  );
  const continuation = messages.some((m) => m.role === "tool");
  const invoke = assigned && !continuation && tools?.some((t) => t.function.name === "shell");
  const delta = invoke
    ? {
        role: "assistant",
        tool_calls: [
          {
            index: 0,
            id: "controlled_tool",
            type: "function",
            function: {
              name: "shell",
              arguments: JSON.stringify({
                command,
                description: "Controlled continuity invocation",
                timeout: 600000,
              }),
            },
          },
        ],
      }
    : { role: "assistant", content: "Fixture complete" };
  res.writeHead(200, { "content-type": "text/event-stream" });
  for (const choice of [
    { index: 0, delta, finish_reason: null },
    { index: 0, delta: {}, finish_reason: invoke ? "tool_calls" : "stop" },
  ])
    res.write(
      "data: " +
        JSON.stringify({
          id: "fixture",
          object: "chat.completion.chunk",
          created: 1,
          model,
          choices: [choice],
        }) +
        "\n\n",
    );
  res.end("data: [DONE]\n\n");
};
createServer(handler).listen(8080);
if (process.env.AX_PROBE_TOKEN)
  createHttpsServer(
    { key: readFileSync("/tls/tls.key"), cert: readFileSync("/tls/tls.crt") },
    handler,
  ).listen(8443);
