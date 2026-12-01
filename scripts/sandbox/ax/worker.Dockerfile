ARG AX_RUNNER_IMAGE
ARG ABRA_WORKER_IMAGE
FROM ${AX_RUNNER_IMAGE} AS ax_runner
FROM ${ABRA_WORKER_IMAGE}
COPY --from=ax_runner /usr/local/bin/ax-runner /usr/local/bin/ax-runner
ENTRYPOINT ["/usr/local/bin/ax-runner"]
