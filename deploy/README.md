# Deploy Banter Box

The same Helm release runs the API and SQLite in both profiles. The `self-hosted` profile also runs the UI. The `external-ui` profile leaves it on Vercel or another host.

| Address | Self-hosted | External UI |
| --- | --- | --- |
| `https://api.example.com` | Ingress to the API, including Socket.IO | Same endpoint |
| `https://chat.example.com` | Ingress to Next.js | Domain on the UI host |
| `banterbox-db:8000` | Private Kubernetes Service | Same service |

The example hostnames below are placeholders. Use the same public API URL across both profiles.

## 1. Prepare the machine

Use a Linux machine or VM running K3s, or an existing Kubernetes cluster. K3s includes Traefik and the `local-path` storage provisioner. Place its storage directory on a persistent disk. On a single machine, the database survives pod replacement but depends on that machine's disk. Keep a backup on another machine or storage service. [K3s installation](https://docs.k3s.io/quick-start) · [K3s storage](https://docs.k3s.io/add-ons/storage)

1. Install [Helm](https://helm.sh/docs/intro/install/) and configure a private kubeconfig for your cluster. Confirm the target with `kubectl config current-context`, then run `kubectl get nodes` and `kubectl get storageclass`. The examples assume the `traefik` ingress class and `local-path` storage class.
2. Point the API DNS name at the machine's public address or a tunnel that forwards HTTPS and WebSocket upgrades. Point the UI name at the machine when using the self-hosted profile. For direct ingress, route ports 80 and 443 to Traefik as needed for HTTPS and certificate issuance. Keep the Kubernetes control plane and SQLite service private. [K3s networking](https://docs.k3s.io/networking/networking-services)
3. Configure TLS for the API and self-hosted UI hosts. Supply TLS Secrets in the release namespace, or install cert-manager and set the `cert-manager.io/cluster-issuer` ingress annotations in the machine values. Verify that the certificate issuer can reach the hostname if using HTTP-01. [cert-manager HTTP-01](https://cert-manager.io/docs/configuration/acme/http01/)

## 2. Build and publish images

The [GitHub Actions workflow](../.github/workflows/check.yml) runs the app checks and container and chart tests. Successful runs on `main`, `v*` tags, or manual dispatch publish Linux amd64 and arm64 images to GHCR. Each image gets a commit tag and, when applicable, a release tag. Copy the registry path and SHA-256 digest from the publish job summaries into machine values. Use the same set of backend digests when switching UI profiles.

Before publishing the UI image, set the GitHub Actions repository variable `PUBLIC_API_URL` to the canonical public HTTPS address of the API, such as `https://api.example.com`. The API and database images can publish without that variable. The UI image includes the API URL in the browser bundle, so changing that URL requires rebuilding the image. For a different registry, build from the same Dockerfiles, pass `--build-arg NEXT_PUBLIC_API_URL=https://api.example.com` to the client build, and set the image repositories in the chart values. [Next.js build-time environment variables](https://nextjs.org/docs/14/app/building-your-application/configuring/environment-variables#bundling-environment-variables-for-the-browser)

## 3. Configure the release

**Live API prerequisite.** Add a production implementation to the [auth provider factory](../api/src/auth/provider.js), publish an API image that includes it, and set `api.auth.provider` to its name. The chart rejects the loopback stub for a running API. If the provider needs credentials, create a separate Kubernetes Secret and set `api.auth.existingSecret` to its name.

From the repository root, copy the machine values template, then provision the namespace and shared API key once:

```bash
cp deploy/values/machine.example.yaml deploy/values/machine.yaml
kubectl create namespace banterbox

key_file=$(mktemp)
openssl rand -hex 32 | tr -d '\n' > "$key_file"
test -s "$key_file"
kubectl -n banterbox create secret generic banterbox-api-key --from-file=API_KEY="$key_file"
rm -f -- "$key_file"
```

Edit `deploy/values/machine.yaml` with your API and UI hostnames, TLS settings, image references, storage, and provider name. Set `api.clientOrigins` to the exact UI origin, including the protocol. During cutover, add the destination's exact preview origin if you need to test before moving the domain. For private images, create a registry pull Secret in the same namespace and reference it via `imagePullSecrets`. [Kubernetes registry Secrets](https://kubernetes.io/docs/tasks/configure-pod-container/pull-image-private-registry/)

The chart creates a SQLite volume claim with retention enabled. To manage it separately, create a writable `ReadWriteOnce` claim and set `database.persistence.existingClaim`. The database process runs as UID and GID 1000. The volume must be writable by that user. Keep the claim name and storage settings fixed when flipping UI profiles. If there is history to import, restore a SQLite backup onto the claim during maintenance before serving traffic.

## 4. Install and switch profiles

Keep the release name and namespace the same for both modes. Use `self-hosted` first to run all three services:

```bash
helm upgrade --install banterbox deploy/helm/banterbox --namespace banterbox \
  -f deploy/values/machine.yaml -f deploy/values/self-hosted.yaml --wait --timeout 5m
```

To move the UI to Vercel, configure the project root as `client`, set `NEXT_PUBLIC_CLIENT_MODE=live`, and set `NEXT_PUBLIC_API_URL` to the same public HTTPS API URL. Use the deployment's preview address to verify sign-in and live messages, then move the UI hostname to Vercel. Change only the last values file in the Helm command:

```bash
helm upgrade --install banterbox deploy/helm/banterbox --namespace banterbox \
  -f deploy/values/machine.yaml -f deploy/values/external-ui.yaml --wait --timeout 5m
```

To switch back, apply the self-hosted profile, verify the UI on the machine, then point the UI hostname back to your ingress. Keep the API DNS record as-is in either direction. If a certificate must be issued before a DNS switch, use a DNS-based certificate challenge or an existing TLS Secret. [Vercel monorepos](https://vercel.com/docs/monorepos) · [cert-manager DNS-01](https://cert-manager.io/docs/configuration/acme/dns01/)

After deploying either profile, check the release and exercise the real browser flow:

```bash
kubectl -n banterbox get deployments,services,ingresses,pvc
helm -n banterbox history banterbox
curl -fsS https://api.example.com/health
```

Sign in from two browser profiles, exchange a message, verify the read receipt, and reload to confirm history. If an application rollout fails, use `helm rollback banterbox REVISION --namespace banterbox --wait`. Helm rollback reverts workloads and configuration. SQLite migrations may require restoring a compatible backup before rolling back the database image.

## SQLite backup and restore

Run the backup from a machine outside the Kubernetes host. It uses SQLite's online backup API, streams the finished snapshot back to your machine, and only renames the local download after it succeeds. Copy successful snapshots to your backup storage. [SQLite backup API](https://www.sqlite.org/backup.html)

```bash
set -e
backup="banterbox-$(date -u +%Y%m%dT%H%M%SZ).db"
remote="/tmp/$backup"
kubectl -n banterbox exec deployment/banterbox-db -- node --input-type=module -e '
  import { DatabaseSync, backup } from "node:sqlite";
  const db = new DatabaseSync("/data/data.db", { readOnly: true });
  try { await backup(db, process.argv[1]); } finally { db.close(); }
' "$remote"
kubectl -n banterbox exec deployment/banterbox-db -- cat "$remote" > "$backup.part"
mv -- "$backup.part" "$backup"
kubectl -n banterbox exec deployment/banterbox-db -- rm -- "$remote"
```

To restore, allow for downtime. Take a fresh backup first if the current data is accessible. Scale the database Deployment to zero and wait for its pod to exit. Run a temporary pod with the deployed database image and the existing claim mounted at `/data`. Give it the same volume group and registry pull Secret if needed. Use the following sequence from an administrative shell. Set `snapshot` to a verified backup file first.

```bash
set -e
snapshot=/path/to/banterbox-backup.db
test -r "$snapshot"
image=$(kubectl -n banterbox get deployment banterbox-db -o jsonpath='{.spec.template.spec.containers[0].image}')
claim=$(kubectl -n banterbox get deployment banterbox-db -o jsonpath='{.spec.template.spec.volumes[0].persistentVolumeClaim.claimName}')
kubectl -n banterbox scale deployment/banterbox-db --replicas=0
kubectl -n banterbox wait --for=delete pod --selector=app.kubernetes.io/instance=banterbox,app.kubernetes.io/component=database --timeout=120s

kubectl -n banterbox create -f - <<YAML
apiVersion: v1
kind: Pod
metadata:
  name: banterbox-restore
spec:
  restartPolicy: Never
  securityContext:
    fsGroup: 1000
  containers:
    - name: restore
      image: ${image}
      imagePullPolicy: IfNotPresent
      command: ["node", "-e", "setInterval(() => {}, 1000)"]
      volumeMounts:
        - name: data
          mountPath: /data
  volumes:
    - name: data
      persistentVolumeClaim:
        claimName: ${claim}
YAML
kubectl -n banterbox wait --for=condition=Ready pod/banterbox-restore --timeout=120s
kubectl -n banterbox exec -i pod/banterbox-restore -- node --input-type=module -e '
  import assert from "node:assert/strict";
  import { createWriteStream, existsSync, mkdtempSync, renameSync } from "node:fs";
  import { pipeline } from "node:stream/promises";
  import { DatabaseSync } from "node:sqlite";

  const staged = mkdtempSync("/data/restore-") + "/data.db";
  await pipeline(process.stdin, createWriteStream(staged));
  const db = new DatabaseSync(staged, { readOnly: true });
  const result = db.prepare("PRAGMA integrity_check").all();
  const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type = ? AND name IN (?, ?) ORDER BY name")
    .all("table", "messages", "schema_migrations");
  db.close();
  assert.deepEqual(result.map(row => row.integrity_check), ["ok"]);
  assert.deepEqual(tables.map(row => row.name), ["messages", "schema_migrations"]);

  const previous = mkdtempSync("/data/pre-restore-");
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    const file = "data.db" + suffix;
    if (existsSync("/data/" + file)) renameSync("/data/" + file, previous + "/" + file);
  }
  renameSync(staged, "/data/data.db");
  console.log("Previous files are in " + previous);
' < "$snapshot"
kubectl -n banterbox delete pod/banterbox-restore --wait=true
kubectl -n banterbox scale deployment/banterbox-db --replicas=1
kubectl -n banterbox rollout status deployment/banterbox-db --timeout=120s
```

Verify restored history before discarding the preserved files. The production chart keeps the claim when you change profiles. A separate backup is still needed for disk failure or an accidental namespace deletion.

## Verify deployment changes

Run `bash scripts/check-chart.sh` with Helm installed. It lints both profiles and checks that their backend resources match. CI also builds the images and tests the UI toggle and SQLite persistence in a disposable Kubernetes cluster. That cluster test scales the API to zero while production auth is pending. The existing Playwright check exercises auth and live messages using the local stub.
