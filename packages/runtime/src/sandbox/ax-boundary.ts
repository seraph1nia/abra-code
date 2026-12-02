/** The AX backend accepts only the enrollment-owned, authenticated entry point. */
export const axBackendIngress = {
  podSelector: { matchLabels: { "app.kubernetes.io/name": "ax-server" } },
  policyTypes: ["Ingress"],
  ingress: [
    {
      from: [
        {
          namespaceSelector: { matchLabels: { "kubernetes.io/metadata.name": "abra-client" } },
          podSelector: { matchLabels: { app: "abra-controller-endpoint" } },
        },
      ],
      ports: [{ protocol: "TCP", port: 8080 }],
    },
  ],
};
