import { parseArgs } from "node:util";
import { randomUUID } from "node:crypto";
import { axRelease, privateCommand, privateJson } from "@abracode/runtime/ax-operator";
import { prepareWorkerRegistry, publishWorker } from "./worker.ts";

const { values } = parseArgs({
  options: {
    tag: {
      type: "string",
      default: "localhost:5001/abra-worker:abra-" + randomUUID().slice(0, 12),
    },
    output: { type: "string" },
  },
});
if (!values.output) throw Error("Usage: pnpm ax:worker [--tag TAG] --output FILE");
await prepareWorkerRegistry();
const image = await publishWorker(async (name, args) => {
  const result = await privateCommand(args, undefined, 1200000);
  console.log(name + " completed");
  return result.toString();
}, values.tag!);
await privateJson(values.output, { worker_image: image, runner_image: axRelease.runner_image });
console.log(image);
