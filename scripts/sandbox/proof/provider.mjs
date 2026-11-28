import { createServer } from "node:http";

const command = "printf 'edit\\n' >> /workspace/edits";
createServer(async (request, response) => {
  if (request.method !== "POST" || request.url !== "/v1/chat/completions") {
    response.writeHead(404).end();
    return;
  }
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const { messages, tools, model } = JSON.parse(Buffer.concat(chunks).toString());
  const assigned = messages.some(
    (message) =>
      message.role === "user" &&
      JSON.stringify(message.content).includes("Lost-reply parser fixture"),
  );
  const continuation = messages.some((message) => message.role === "tool");
  console.log(JSON.stringify({ assigned, continuation }));
  const edit = assigned && !continuation && tools?.some((tool) => tool.function.name === "shell");
  const delta = edit
    ? {
        role: "assistant",
        tool_calls: [
          {
            index: 0,
            id: "append_one",
            type: "function",
            function: {
              name: "shell",
              arguments: JSON.stringify({ command, description: "Record one edit" }),
            },
          },
        ],
      }
    : { role: "assistant", content: "Fixture complete" };
  response.writeHead(200, { "content-type": "text/event-stream" });
  for (const choice of [
    { index: 0, delta, finish_reason: null },
    { index: 0, delta: {}, finish_reason: edit ? "tool_calls" : "stop" },
  ]) {
    response.write(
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
  }
  response.end("data: [DONE]\n\n");
}).listen(8080);
