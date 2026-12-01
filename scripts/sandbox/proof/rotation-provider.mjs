import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

let upstreamKey = randomUUID(),
  gatewayKey = upstreamKey,
  version = 1;
let admissions = 0,
  workerAdmissions = 0,
  auxiliaryAdmissions = 0,
  rejectedOldKey = false;
const read = async (req) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString();
};
createServer(async (req, res) => {
  if (req.headers.authorization !== "Bearer " + upstreamKey) {
    res.writeHead(401).end();
    return;
  }
  const input = JSON.parse(await read(req));
  admissions++;
  if (input.tools?.length) workerAdmissions++;
  else auxiliaryAdmissions++;
  res.writeHead(200, { "content-type": "text/event-stream" });
  for (const choice of [
    {
      index: 0,
      delta: { role: "assistant", content: "Credential version " + version },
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
}).listen(8081, "127.0.0.1");

// Models see a stable virtual key. Upstream credentials stay at the gateway.
createServer(async (req, res) => {
  if (req.url === "/health") {
    res.writeHead(200).end("healthy");
    return;
  }
  if (req.headers.authorization !== "Bearer fixture-virtual-key") {
    res.writeHead(401).end();
    return;
  }
  const upstream = await fetch("http://127.0.0.1:8081/" + req.url, {
    method: "POST",
    headers: { authorization: "Bearer " + gatewayKey },
    body: await read(req),
  });
  res.writeHead(upstream.status, { "content-type": "text/event-stream" });
  res.end(Buffer.from(await upstream.arrayBuffer()));
}).listen(8080);

// Administrative control is reachable only through kubectl exec in the owned pod.
createServer(async (req, res) => {
  if (req.url === "/rotate" && req.method === "POST") {
    const old = upstreamKey;
    upstreamKey = randomUUID();
    gatewayKey = upstreamKey;
    version++;
    rejectedOldKey =
      (
        await fetch("http://127.0.0.1:8081/", {
          method: "POST",
          headers: { authorization: "Bearer " + old },
          body: "{}",
        })
      ).status === 401;
  }
  res.writeHead(200, { "content-type": "application/json" }).end(
    JSON.stringify({
      version,
      admissions,
      worker_admissions: workerAdmissions,
      auxiliary_admissions: auxiliaryAdmissions,
      rejected_old_key: rejectedOldKey,
    }),
  );
}).listen(8082, "127.0.0.1");
