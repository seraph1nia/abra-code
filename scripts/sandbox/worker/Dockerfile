FROM node:26.13.0-bookworm-slim@sha256:add5c17c14752c54d2f3d519ec46a3815684d41c33f198bcb09fb998f7dcbf68
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates chromium fonts-liberation fonts-noto-color-emoji && rm -rf /var/lib/apt/lists/*
ENV AGENT_BROWSER_EXECUTABLE_PATH=/usr/bin/chromium
RUN npm install --global @opencode/cli@2.3.0 @fission-ai/openspec@2.0.0 pnpm@12.21.0 && openspec --version && pnpm --version && opencode --version && npm cache clean --force
RUN npm install --global @alibaba-group/open-code-review@1.13.13 && ocr --version && npm cache clean --force
RUN npm install --global agent-browser@0.43.0 && agent-browser --version && chromium --version && npm cache clean --force
WORKDIR /workspace
ENTRYPOINT ["opencode", "serve", "--hostname", "0.0.0.0", "--port", "80"]

WORKDIR /opt/abra
RUN npm install --no-audit --no-fund --omit=dev --save-exact @opencode/plugin@2.3.0 @opencode/schema@2.3.0 effect@4.1.4 @effect/platform-node@4.1.4 yaml@2.9.1 && npm cache clean --force
COPY packages/runtime/ packages/runtime/
COPY packages/contracts/ packages/contracts/
COPY packages/agents/ packages/agents/
RUN mkdir -p node_modules/@abracode && ln -s ../../packages/contracts node_modules/@abracode/contracts && ln -s ../../packages/agents node_modules/@abracode/agents
COPY scripts/sandbox/worker/plugin/package.json plugin/package.json
RUN printf '%s\n' 'import { sandboxWorker } from "@abracode/agents/sandbox-worker"; import { specCheckpoint } from "../packages/runtime/src/sandbox/actor-spec.ts"; export default sandboxWorker(specCheckpoint);' > plugin/index.mjs
RUN node --input-type=module -e 'await import("./packages/contracts/src/workflow/worker-report.ts")'
ENV OPENCODE_CONFIG_DIR=/opt/abra/config
RUN mkdir -p /opt/abra/config && printf '%s\n' '{"plugins":["/opt/abra/plugin"]}' > /opt/abra/config/opencode.json
WORKDIR /workspace
