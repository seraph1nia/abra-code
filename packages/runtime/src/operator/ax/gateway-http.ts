import { request } from "node:https";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { IncomingMessage } from "node:http";
import { StringDecoder } from "node:string_decoder";
import { CredentialError } from "../../sandbox/credential-material.ts";
import { KubeOperator } from "./operator-native.ts";
import { Schema } from "effect";

const StreamEvent = Schema.fromJsonString(
  Schema.Struct({
    choices: Schema.optionalKey(
      Schema.Array(
        Schema.Struct({
          delta: Schema.optionalKey(
            Schema.NullOr(
              Schema.Struct({
                tool_calls: Schema.optionalKey(
                  Schema.Array(
                    Schema.Struct({
                      index: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
                      function: Schema.optionalKey(
                        Schema.NullOr(
                          Schema.Struct({
                            name: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(256))),
                          }),
                        ),
                      ),
                    }),
                  ).check(Schema.isMaxLength(128)),
                ),
              }),
            ),
          ),
        }),
      ).check(Schema.isMaxLength(128)),
    ),
  }),
);

/** Strict TLS to the selected origin. HTTP errors never retain response/auth bodies. */
export async function withGatewayResponse<A>(
  native: KubeOperator,
  state: string,
  path: string,
  key: string,
  body: unknown,
  use: (response: IncomingMessage) => Promise<A>,
  timeout = 60000,
  signal?: AbortSignal,
) {
  const forward = await native.openForward("abra-model", "service/litellm", 443, signal);
  try {
    const ca = await readFile(join(state, "tls/ca.pem"));
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const { response, cancel } = await new Promise<{
        response: IncomingMessage;
        cancel: () => void;
      }>((resolve, reject) => {
        const req = request(
          {
            host: "127.0.0.1",
            port: forward.port,
            path,
            ca,
            rejectUnauthorized: true,
            method: body === undefined ? "GET" : "POST",
            headers: { authorization: "Bearer " + key, "content-type": "application/json" },
            signal,
          },
          (response) => resolve({ response, cancel: () => req.destroy() }),
        );
        timer = setTimeout(() => req.destroy(new Error("gateway timeout")), timeout);
        req.on("error", () => reject(new CredentialError("gateway_route_or_tls_unavailable")));
        req.end(body === undefined ? undefined : JSON.stringify(body));
      });
      try {
        if (!response.statusCode || response.statusCode >= 400)
          throw new CredentialError("gateway_http_" + (response.statusCode ?? "unavailable"));
        return await use(response);
      } finally {
        response.destroy();
        cancel();
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
  } finally {
    await forward.close();
  }
}

export async function gatewayJson(
  native: KubeOperator,
  state: string,
  path: string,
  key: string,
  body?: unknown,
): Promise<unknown> {
  return withGatewayResponse(native, state, path, key, body, async (response) => {
    const chunks: Buffer[] = [];
    let length = 0;
    for await (const chunk of response) {
      const data = Buffer.from(chunk);
      length += data.length;
      if (length > 8 * 1024 * 1024) throw new CredentialError("gateway_response_too_large");
      chunks.push(data);
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString());
    } catch {
      throw new CredentialError("gateway_response_invalid");
    }
  });
}

export async function gatewayProbe(native: KubeOperator, state: string, key: string) {
  const body = {
    model: "abra-apply",
    stream: true,
    messages: [{ role: "user", content: "Call the record_probe tool once with value ready." }],
    tools: [
      {
        type: "function",
        function: {
          name: "record_probe",
          description: "Record an installation probe",
          parameters: {
            type: "object",
            properties: { value: { type: "string" } },
            required: ["value"],
          },
        },
      },
    ],
    tool_choice: { type: "function", function: { name: "record_probe" } },
  };
  return withGatewayResponse(
    native,
    state,
    "/v1/chat/completions",
    key,
    body,
    async (response) => {
      let bytes = 0;
      let pending = "",
        chunks = 0;
      const decoder = new StringDecoder("utf8");
      const tools = new Map<number, string>();
      const event = (line: string) => {
        if (!line.startsWith("data: ") || line.trim() === "data: [DONE]") return;
        let value: typeof StreamEvent.Type;
        try {
          value = Schema.decodeSync(StreamEvent)(line.slice(6));
        } catch {
          throw new CredentialError("gateway_stream_invalid");
        }
        chunks++;
        if (chunks > 4096) throw new CredentialError("gateway_stream_too_large");
        for (const choice of value.choices ?? [])
          for (const call of choice.delta?.tool_calls ?? [])
            if (call.function?.name)
              tools.set(call.index ?? 0, (tools.get(call.index ?? 0) ?? "") + call.function.name);
      };
      for await (const chunk of response) {
        bytes += Buffer.byteLength(chunk);
        if (bytes > 8 * 1024 * 1024) throw new CredentialError("gateway_stream_too_large");
        pending += decoder.write(Buffer.from(chunk));
        if (pending.length > 1024 * 1024)
          throw new CredentialError("gateway_stream_event_too_large");
        let end: number;
        while ((end = pending.indexOf("\n")) >= 0) {
          event(pending.slice(0, end).trimEnd());
          pending = pending.slice(end + 1);
        }
      }
      pending += decoder.end();
      if (pending.trim()) event(pending);
      if (!chunks || ![...tools.values()].includes("record_probe"))
        throw new CredentialError("gateway_tool_probe_unconfirmed");
      return { streaming: true, tool_invocation: true, chunks, tls_verified: true };
    },
    120000,
  );
}
