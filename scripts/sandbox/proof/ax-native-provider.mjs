import { createServer } from "node:https";
import { createServer as controlServer } from "node:http";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
let key = randomUUID(),
  version = 1,
  admissions = 0;
createServer(
  { key: readFileSync("/tls/tls.key"), cert: readFileSync("/tls/tls.crt") },
  async (req, res) => {
    if (req.headers.authorization !== "Bearer " + key) {
      res.writeHead(401).end();
      return;
    }
    if (req.url === "/health") {
      res.end(JSON.stringify({ version }));
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const input = JSON.parse(Buffer.concat(chunks).toString());
    admissions++;
    res.writeHead(200, { "content-type": "text/event-stream" });
    for (const choice of [
      {
        index: 0,
        delta: { role: "assistant", content: "AX credential version " + version },
        finish_reason: null,
      },
      { index: 0, delta: {}, finish_reason: "stop" },
    ])
      res.write(
        "data: " +
          JSON.stringify({
            id: randomUUID(),
            object: "chat.completion.chunk",
            created: 1,
            model: input.model,
            choices: [choice],
          }) +
          "\n\n",
      );
    res.end("data: [DONE]\n\n");
  },
).listen(8443, "0.0.0.0");
controlServer((req, res) => {
  if (req.url === "/rotate") {
    key = randomUUID();
    version++;
  }
  res.setHeader("content-type", "application/json");
  res.end(
    JSON.stringify({ version, admissions, ...(["/key", "/rotate"].includes(req.url) && { key }) }),
  );
}).listen(8082, "127.0.0.1");
