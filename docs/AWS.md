# Kubernetes, on a laptop or on AWS

## On your laptop

1. In Docker Desktop open **Settings > Kubernetes** and turn it on.
2. Install Traefik, which receives web traffic and forwards it to the services:

```bash
helm repo add traefik https://traefik.github.io/charts
helm install traefik traefik/traefik --namespace traefik --create-namespace
```

3. Create the secrets file and start everything:

```bash
cp k8s/overlays/local/secrets.env.example k8s/overlays/local/secrets.env
skaffold run
```

Open http://localhost. Use `skaffold dev` to rebuild whenever you save.

**Why not ingress-nginx?** It was retired in March 2026 and gets no more security fixes. Traefik reads the same standard Ingress files. `ingress-images.tar` is no longer needed.

## On AWS

An EKS control plane costs about $0.10 an hour, plus the machines. Delete the cluster when you finish a demo.

1. **Cluster**

```bash
eksctl create cluster --name capstone --region ap-south-1 --nodes 2 --node-type t3.large --with-oidc
```

2. **Network policies and scaling.** The rules that isolate sandboxes do nothing until the network add-on enforces them, so do not skip this.

```bash
aws eks update-addon --cluster-name capstone --addon-name vpc-cni --configuration-values '{"enableNetworkPolicy":"true"}'
aws eks create-addon --cluster-name capstone --addon-name metrics-server
```

3. **Images.** Create four ECR repositories (`capstone/backend`, `capstone/agent`, `capstone/template`, `capstone/sync-agent`), then build and push each one:

```bash
docker build -t ACCOUNT.dkr.ecr.ap-south-1.amazonaws.com/capstone/backend .
docker build -t ACCOUNT.dkr.ecr.ap-south-1.amazonaws.com/capstone/agent -f Sandbox/agent/dockerfile Sandbox/agent
docker build -t ACCOUNT.dkr.ecr.ap-south-1.amazonaws.com/capstone/template -f Sandbox/template/dockerfile Sandbox/template
docker build -t ACCOUNT.dkr.ecr.ap-south-1.amazonaws.com/capstone/sync-agent -f Sandbox/sync-agent/dockerfile Sandbox/sync-agent
```

4. **Traefik and certificates.** Install Traefik with Helm as above, then cert-manager. Create a wildcard certificate named `capstone-tls` with a DNS check, because subdomains are created on the fly.
5. **DNS.** Point `app`, `*.preview`, `*.agent` and `*.site` at Traefik's load balancer.
6. **Settings.** In `k8s/overlays/aws` replace the account number, region and `example.com`. Copy `secrets.env.example` to `secrets.env` and fill it in.
7. **Start**

```bash
kubectl apply -k k8s/overlays/aws
```

### Copying projects to S3 (optional)

Versions are already kept in MongoDB. For a second copy, add `S3_BUCKET` to the config patch and create a secret called `aws` in the `sandboxes` namespace with `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and `AWS_REGION`. Use an IAM user that can reach only that bucket.
