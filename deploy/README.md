# Deploy Banter Box

The same Helm release runs the API and SQLite in both profiles. The `self-hosted` profile also runs the UI. The `external-ui` profile leaves it on Vercel or another host.

| Address | Self-hosted | External UI |
| --- | --- | --- |
| API used by the UI server | Private Service at `http://banterbox-api:8080` | TLS endpoint such as `https://api.example.com` |
| `https://chat.example.com` | Ingress to SvelteKit | Domain on the UI host |
| SQLite | API volume at `/data/data.db` | Same volume |

Both profiles serve the browser through SvelteKit. The UI server calls the same chat API and forwards each guest’s session credential. Only the API mounts the SQLite volume.

For automatic upgrades after a successful main build, follow the [pull-based deployment setup](continuous-delivery.md). The manual installation and recovery steps follow.

## 1. Prepare the machine

Use a Linux machine or VM running K3s, or an existing Kubernetes cluster. K3s includes Traefik and the `local-path` storage provisioner. Place its storage directory on a persistent disk. On a single machine, the database survives pod replacement but depends on that machine's disk. Keep a backup on another machine or storage service. [K3s installation](https://docs.k3s.io/quick-start) · [K3s storage](https://docs.k3s.io/add-ons/storage)

1. Install [Helm](https://helm.sh/docs/intro/install/) and configure a private kubeconfig for your cluster. Confirm the target with `kubectl config current-context`, then run `kubectl get nodes` and `kubectl get storageclass`. The examples assume the `traefik` ingress class and `local-path` storage class.
2. Point the UI name at the machine when using the self-hosted profile. To support an external UI, point the API name at an ingress or tunnel that supports HTTPS and WebSocket upgrades. A self-hosted-only installation can set `api.ingress.enabled=false`. For direct ingress, route ports 80 and 443 to Traefik as needed for HTTPS and certificate issuance. Keep the Kubernetes control plane private. [K3s networking](https://docs.k3s.io/networking/networking-services)
3. Configure TLS for the API and self-hosted UI hosts. Supply TLS Secrets in the release namespace, or install cert-manager and set the `cert-manager.io/cluster-issuer` ingress annotations in the machine values. Verify that the certificate issuer can reach the hostname if using HTTP-01. [cert-manager HTTP-01](https://cert-manager.io/docs/configuration/acme/http01/)

## 2. Build and publish images

The [GitHub Actions workflow](../.github/workflows/check.yml) runs the app checks and container and chart tests. Successful runs on `main`, `v*` tags, or manual dispatch publish Linux amd64 and arm64 images to GHCR. Each image gets a commit tag and, when applicable, a release tag. Copy the registry path and SHA-256 digest from the publish job summaries into machine values. Use the same API digest when switching UI profiles.

The UI image runs the SvelteKit Node adapter. Helm sets `CHAT_API_URL` to the in-cluster API Service, `CHAT_MODE=live`, and `ORIGIN` to the HTTPS UI ingress origin. If a different proxy terminates HTTPS, set `ui.origin` to the exact origin users open in their browser. SvelteKit uses it for form and request origin checks. Set `ui.themeSwitcherEnabled=false` to hide the theme selector. These settings take effect when the pod starts. Remove the former `ui.publicApiUrl` from machine values. The chart uses the cluster's default StorageClass and IngressClass unless machine values select them. Both images run as UID and GID 1000 with the restricted Pod Security settings.

## 3. Configure the release

The chart starts one API replica in guest mode. Visitors choose a username. SQLite keeps guest sessions on the same persistent volume as chat history.

From the repository root, copy the machine values template, then provision the namespace once:

```bash
cp deploy/values/machine.example.yaml deploy/values/machine.yaml
kubectl create namespace banterbox
```

Edit `deploy/values/machine.yaml` with your API and UI hostnames, TLS settings, image references, and storage. `api.clientOrigins` is the CORS allowlist for any legacy browser clients that call the API directly. For private images, create a registry pull Secret in the same namespace and reference it via `imagePullSecrets`. [Kubernetes registry Secrets](https://kubernetes.io/docs/tasks/configure-pod-container/pull-image-private-registry/)

The chart creates a SQLite volume claim with retention enabled. To manage it separately, create a writable `ReadWriteOnce` claim and set `api.persistence.existingClaim`. The API process runs as UID and GID 1000. The volume must be writable by that user. Keep the claim name and storage settings fixed when flipping UI profiles. If there is history to import, restore a SQLite backup onto the claim during maintenance before serving traffic.

## 4. Install and switch profiles

Keep the release name and namespace the same for both modes. Use `self-hosted` first to run both workloads:

```bash
helm upgrade --install banterbox deploy/helm/banterbox --namespace banterbox \
  -f deploy/values/machine.yaml -f deploy/values/self-hosted.yaml --wait --timeout 5m
```

For the external profile, enable API ingress with the real API host and certificate in the machine values. To move the UI to Vercel, select the SvelteKit preset with project root `client` and Node 24. The Vercel build selects the Vercel adapter. Configure the server environment in Preview and Production with `CHAT_MODE=live`, `CHAT_API_URL=https://api.example.com`, and `THEME_SWITCHER_ENABLED=true` or `false`. Use a backend TLS endpoint reachable by the Vercel functions. Test guest posting on the preview, then move the UI hostname to Vercel. Keeping the same UI origin lets returning guests keep their browser session. Change only the last values file in the Helm command:

```bash
helm upgrade --install banterbox deploy/helm/banterbox --namespace banterbox \
  -f deploy/values/machine.yaml -f deploy/values/external-ui.yaml --wait --timeout 5m
```

To switch back, apply the self-hosted profile, verify the UI on the machine, then point the UI hostname back to your ingress. Keep the API DNS record as-is in either direction. If a certificate must be issued before a DNS switch, use a DNS-based certificate challenge or an existing TLS Secret. [Vercel monorepos](https://vercel.com/docs/monorepos) · [cert-manager DNS-01](https://cert-manager.io/docs/configuration/acme/dns01/)

The browser sends commands and receives server-sent events (SSE) over the UI origin. Ordinary upstream HTTP requests time out after 10 seconds. Configure the UI reverse proxy to stream `text/event-stream` responses immediately and allow idle periods longer than the 15-second heartbeat. For ingress-nginx set `nginx.ingress.kubernetes.io/proxy-buffering: "off"` and a suitable `nginx.ingress.kubernetes.io/proxy-read-timeout` on the UI ingress. Allow WebSocket upgrades and an idle timeout longer than Socket.IO’s ping interval plus timeout on the API ingress when using Vercel. External functions have a maximum invocation duration. Verify that the event stream reconnects and reloads message history when a function ends.

After deploying either profile, check the release and exercise the real browser flow:

```bash
kubectl -n banterbox get deployments,services,ingresses,pvc
helm -n banterbox history banterbox
curl -fsS https://chat.example.com/signin > /dev/null
```

Join with a username from each of two browser profiles, exchange a message, verify the read receipt, and reload to confirm history. For a rollback within compatible SvelteKit releases, use `helm rollback banterbox REVISION --namespace banterbox --wait` after verifying the target UI and API support the current guest sessions. Helm rollback reverts workloads and configuration. SQLite migrations may require restoring a compatible backup before rolling back the API image.

## SQLite backup and restore

Run the backup from a machine outside the Kubernetes host. It uses SQLite's online backup API, streams the finished snapshot back to your machine, and only renames the local download after it succeeds. Copy successful snapshots to your backup storage. [SQLite backup API](https://www.sqlite.org/backup.html)

```bash
set -e
umask 077
backup="banterbox-$(date -u +%Y%m%dT%H%M%SZ).db"
remote="/tmp/$backup"
kubectl -n banterbox exec deployment/banterbox-api -- node --input-type=module -e '
  import { DatabaseSync, backup } from "node:sqlite";
  const db = new DatabaseSync("/data/data.db", { readOnly: true });
  try { await backup(db, process.argv[1]); } finally { db.close(); }
' "$remote"
kubectl -n banterbox exec deployment/banterbox-api -- cat "$remote" > "$backup.part"
mv -- "$backup.part" "$backup"
kubectl -n banterbox exec deployment/banterbox-api -- rm -- "$remote"
```

To restore, allow for downtime. Take a fresh backup first if the current data is accessible. Scale the API Deployment to zero and wait for its pod to exit. Run a temporary pod with the deployed API image and the existing claim mounted at `/data`. The following shell commands use `jq` to copy the image, volume, security settings, and registry pull Secrets from the installed Deployment. Set `snapshot` to a verified backup file first.

```bash
set -e
snapshot=/path/to/banterbox-backup.db
test -r "$snapshot"
kubectl -n banterbox scale deployment/banterbox-api --replicas=0
kubectl -n banterbox wait --for=delete pod --selector=app.kubernetes.io/instance=banterbox,app.kubernetes.io/component=api --timeout=120s

kubectl -n banterbox get deployment banterbox-api -o json | jq '{
  apiVersion: "v1",
  kind: "Pod",
  metadata: {name: "banterbox-restore"},
  spec: (.spec.template.spec
    | .restartPolicy = "Never"
    | .containers = [.containers[] | select(.name == "api")
      | del(.startupProbe, .readinessProbe, .livenessProbe, .ports, .env)
      | .name = "restore"
      | .command = ["node", "-e", "setInterval(() => {}, 1000)"]])
}' | kubectl -n banterbox create -f -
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
kubectl -n banterbox scale deployment/banterbox-api --replicas=1
kubectl -n banterbox rollout status deployment/banterbox-api --timeout=120s
```

Verify restored history before discarding the preserved files. The production chart keeps the claim when you change profiles. A separate backup is still needed for disk failure or an accidental namespace deletion.

## Verify deployment changes

Run `bash scripts/check-chart.sh` with Helm installed. It lints both profiles and checks that their backend resources match. CI also builds the images and tests the UI toggle and SQLite persistence in a disposable Kubernetes cluster. Playwright connects through loopback ports mapped to the deployed UI and API, joins as two guests, exchanges a message, and checks identity and history after refresh.
