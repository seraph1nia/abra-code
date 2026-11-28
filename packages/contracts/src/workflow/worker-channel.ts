import { Rpc } from "@opencode/schema/rpc";

const object = { type: "object" as const, additionalProperties: true };
/** Called by the controller on the authenticated actor route. */
export const workerChannel = Rpc.define({
  id: "abra-sandbox-worker",
  methods: {
    bind: { input: object, output: object },
    poll: { input: object, output: object },
    answer: { input: object, output: object },
    check: { input: object, output: object },
    source: { input: object, output: object },
    workspace: { input: object, output: object },
    plan: { input: object, output: object },
    candidate: { input: object, output: object },
    capture: { input: object, output: object },
    inventory: { input: object, output: object },
  },
  events: {},
});
