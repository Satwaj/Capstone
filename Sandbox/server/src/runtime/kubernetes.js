import { sandboxToken } from "@capstone/shared";

const NAMESPACE = process.env.SANDBOX_NAMESPACE || "default";
const TEMPLATE_IMAGE = process.env.TEMPLATE_IMAGE || "template";
const AGENT_IMAGE = process.env.AGENT_IMAGE || "agent";
const SYNC_IMAGE = process.env.SYNC_AGENT_IMAGE || "sync-agent";
const PULL_POLICY = "IfNotPresent";

const podName = (id) => `sandbox-pod-${id}`;
const serviceName = (id) => `sandbox-service-${id}`;

let clientPromise;
function client() {
  // Loaded on first use, so the Render build never needs a kubeconfig.
  clientPromise ??= import("@kubernetes/client-node").then((k8s) => {
    const config = new k8s.KubeConfig();
    config.loadFromDefault();
    return config.makeApiClient(k8s.CoreV1Api);
  });
  return clientPromise;
}

const containerSecurity = {
  allowPrivilegeEscalation: false,
  capabilities: { drop: ["ALL"] },
};
const workspaceMount = [{ name: "workspace", mountPath: "/workspace" }];

const awsEnv = ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_REGION"].map((key) => ({
  name: key,
  valueFrom: { secretKeyRef: { name: "aws", key } },
}));

export function podManifest({ sandboxId, projectId, restoreFromS3 = false }) {
  const containers = [
    {
      name: "preview",
      image: TEMPLATE_IMAGE,
      imagePullPolicy: PULL_POLICY,
      ports: [{ containerPort: 5173 }],
      securityContext: containerSecurity,
      resources: { requests: { cpu: "100m", memory: "192Mi" }, limits: { cpu: "1", memory: "1Gi" } },
      volumeMounts: workspaceMount,
    },
    {
      name: "agent",
      image: AGENT_IMAGE,
      imagePullPolicy: PULL_POLICY,
      ports: [{ containerPort: 3000 }],
      securityContext: containerSecurity,
      env: [{ name: "AGENT_TOKEN", value: sandboxToken({ sandboxId, projectId: String(projectId) }) }, { name: "HOME", value: "/tmp" }],
      readinessProbe: { httpGet: { path: "/health", port: 3000 }, periodSeconds: 2 },
      resources: { requests: { cpu: "100m", memory: "128Mi" }, limits: { cpu: "1", memory: "1Gi" } },
      volumeMounts: workspaceMount,
    },
  ];

  // Optional copy of the project in S3. Checkpoints in MongoDB are the primary store.
  if (process.env.S3_BUCKET) {
    containers.push({
      name: "sync-agent",
      image: SYNC_IMAGE,
      imagePullPolicy: PULL_POLICY,
      securityContext: containerSecurity,
      env: [
        { name: "PROJECT_ID", value: String(projectId) },
        { name: "S3_BUCKET", value: process.env.S3_BUCKET },
        { name: "RESTORE_FROM_S3", value: String(restoreFromS3) },
        ...awsEnv,
      ],
      resources: { requests: { cpu: "50m", memory: "64Mi" }, limits: { cpu: "250m", memory: "256Mi" } },
      volumeMounts: workspaceMount,
    });
  }

  return {
    metadata: { name: podName(sandboxId), labels: { app: "user-sandbox", sandboxId } },
    spec: {
      // User code runs here: no cluster credentials, no root, no service discovery.
      automountServiceAccountToken: false,
      enableServiceLinks: false,
      securityContext: {
        runAsNonRoot: true,
        runAsUser: 1000,
        runAsGroup: 1000,
        fsGroup: 1000,
        seccompProfile: { type: "RuntimeDefault" },
      },
      terminationGracePeriodSeconds: 5,
      volumes: [{ name: "workspace", emptyDir: { sizeLimit: "2Gi" } }],
      initContainers: [
        {
          name: "copy-template",
          image: TEMPLATE_IMAGE,
          imagePullPolicy: PULL_POLICY,
          command: ["sh", "-c", "cp -r /workspace/. /seed/"],
          securityContext: containerSecurity,
          resources: { requests: { cpu: "100m", memory: "64Mi" }, limits: { cpu: "1", memory: "512Mi" } },
          volumeMounts: [{ name: "workspace", mountPath: "/seed" }],
        },
      ],
      containers,
    },
  };
}

const serviceManifest = (sandboxId) => ({
  metadata: { name: serviceName(sandboxId), labels: { app: "user-sandbox", sandboxId } },
  spec: {
    selector: { sandboxId },
    ports: [
      { name: "preview", port: 80, targetPort: 5173 },
      { name: "agent", port: 3000, targetPort: 3000 },
    ],
  },
});

export async function create(options) {
  const api = await client();
  await api.createNamespacedPod({ namespace: NAMESPACE, body: podManifest(options) });
  await api.createNamespacedService({ namespace: NAMESPACE, body: serviceManifest(options.sandboxId) });
}

const ignoreMissing = (error) => {
  if (error.code !== 404) throw error;
};

export async function destroy(sandboxId) {
  const api = await client();
  await api.deleteNamespacedPod({ namespace: NAMESPACE, name: podName(sandboxId), gracePeriodSeconds: 0 }).catch(ignoreMissing);
  await api.deleteNamespacedService({ namespace: NAMESPACE, name: serviceName(sandboxId) }).catch(ignoreMissing);
}

export async function list() {
  const api = await client();
  const pods = await api.listNamespacedPod({ namespace: NAMESPACE, labelSelector: "app=user-sandbox" });
  return pods.items.map((pod) => pod.metadata.labels.sandboxId);
}
