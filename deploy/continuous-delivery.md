# Automatic releases on K3s

A push to main runs the existing application and Kind deployment checks. Once all three multi-architecture images publish, Actions packages their exact registry digests into a single Helm chart and pushes it to GHCR. Flux checks GHCR every five minutes and upgrades the existing `banterbox` release when a newer complete chart appears. A delayed older build has a lower chart version. PRs, tags, and manual builds cannot promote a production chart. The source commit is the chart's app version.

## One-time setup on the server

1. **Prepare the cluster and the first release.** Merge the CD workflow and wait for the **release-chart** job on main to succeed. Record the chart version and registry URL from its summary. On your Linux server, use the repo checkout at that revision, Helm 3, kubectl, and a Flux v2 CLI supporting `OCIRepository/v1` and `HelmRelease/v2`. Install the [Flux CLI](https://fluxcd.io/flux/installation/#install-the-flux-cli) for your architecture. Use the private kubeconfig for your target cluster. For a new host, follow [Prepare the machine](README.md#1-prepare-the-machine) for K3s, persistent storage, DNS and TLS. Run the following from the repo root.

   ```bash
   kubectl config current-context
   kubectl get nodes,storageclass
   helm list -A
   flux check --pre
   ```

   Allow outbound HTTPS from the cluster to GHCR and its blob download endpoints. The server polls the registry. GitHub needs no server SSH key or kubeconfig.

2. **Preserve site settings and data.** For an existing install, confirm the release name and namespace are both `banterbox`, save its values and history privately, and take an off-host [SQLite backup](README.md#sqlite-backup-and-restore). Keep the same PVC settings, shared secret, profile and UI hostname. If the old UI is still Next.js, complete the [staged migration](README.md#upgrading-an-existing-nextjs-deployment) first. For a fresh install, create the namespace and shared API key following [Configure the release](README.md#3-configure-the-release).

   ```bash
   umask 077
   mkdir -p ~/banterbox-cd
   cp deploy/values/cd-machine.example.yaml ~/banterbox-cd/machine.yaml
   # Existing installations only:
   # helm get values banterbox -n banterbox > ~/banterbox-cd/previous-values.yaml
   # helm history banterbox -n banterbox > ~/banterbox-cd/previous-history.txt
   ```

   Edit `~/banterbox-cd/machine.yaml`. Set your real UI hostname, client origins, TLS secret, storage class, PVC settings, and secret **names**. Leave out all component `image` sections so the chart supplies the digests. The example runs all three services and keeps the API internal. For the Vercel profile set `ui.enabled: false`, enable API ingress with its real TLS host, and keep Vercel's existing frontend deployment and environment settings. The cluster rollout then covers API and database.

3. **Install the pull controllers.** If Flux is already installed, confirm source-controller and helm-controller are current and healthy with `flux check`. For a fresh Flux installation:

   ```bash
   flux install --components=source-controller,helm-controller
   flux check
   ```

4. **Load the site values and register the suspended release.** Review `deploy/flux/production.yaml` if your GHCR owner or repo differs. The deployer role is scoped to the app namespace.

   ```bash
   kubectl -n banterbox create configmap banterbox-machine \
     --from-file=values.yaml="$HOME/banterbox-cd/machine.yaml" \
     --dry-run=client -o yaml | kubectl apply -f -
   kubectl apply -f deploy/flux/production.yaml
   ```

   **Private GHCR packages:** give a read-only registry identity access to the chart and images. If needed, create a registry secret using a GitHub classic PAT with `read:packages` and the following commands (requires Docker CLI). Use a temporary clean Docker config. For private images also add `imagePullSecrets: [{name: ghcr-read}]` to the machine values and rerun the ConfigMap command. For a private chart tell Flux to use the secret as shown below. Public packages allow anonymous pulls.

   ```bash
   (
     set -e
     export DOCKER_CONFIG="$(mktemp -d)"
     trap 'rm -rf -- "$DOCKER_CONFIG"' EXIT
     read -rp 'GHCR username: ' registry_user
     read -rsp 'GHCR read token: ' registry_token
     echo
     printf '%s' "$registry_token" | docker login ghcr.io -u "$registry_user" --password-stdin
     unset registry_token
     kubectl -n banterbox create secret generic ghcr-read \
       --type=kubernetes.io/dockerconfigjson \
       --from-file=.dockerconfigjson="$DOCKER_CONFIG/config.json" \
       --dry-run=client -o yaml | kubectl apply -f -
   )
   kubectl -n banterbox patch ocirepository banterbox --type=merge \
     -p '{"spec":{"secretRef":{"name":"ghcr-read"}}}'
   ```

5. **Review and enable the first deployment.** Confirm the source revision matches the successful workflow. To inspect the rendered workloads, use the exact chart version from its summary. For a private chart first authenticate the local Helm CLI to GHCR with a read-only credential.

   ```bash
   flux reconcile source oci banterbox -n banterbox
   flux get sources oci -n banterbox
   read -rp 'Chart version from the workflow summary: ' chart_version
   helm template banterbox oci://ghcr.io/vincentqdo/chat-app-charts/banterbox \
     --namespace banterbox --version "$chart_version" \
     -f ~/banterbox-cd/machine.yaml > ~/banterbox-cd/rendered.yaml
   ```

   Compare image digests, volume claim, hostnames, and enabled components with your intended deployment. Then enable automatic upgrades:

   ```bash
   flux resume helmrelease banterbox -n banterbox
   flux reconcile helmrelease banterbox -n banterbox
   flux get helmreleases -n banterbox
   helm history banterbox -n banterbox
   kubectl -n banterbox get deployments,pvc,ingress
   ```

   Open the HTTPS UI and exchange a message between two browser profiles. On an upgrade, also confirm existing history survived. Future successful main releases deploy automatically. Watch Actions for build failures and the HelmRelease Ready condition for deployment failures. Reapply the ConfigMap and reconcile the release when you change machine settings.

## Publish the self-hosted UI through Cloudflare Tunnel

If you already run an in-cluster cloudflared connector for Vibe, reuse that tunnel. Keep its token in the connector's Kubernetes Secret. Flux continues to pull releases independently of this traffic route.

1. Choose a hostname in your Cloudflare zone. For example, use `banterbox.example.com` and keep Vibe's existing hostname assigned to Vibe. Changing an existing app's UI hostname changes which host-only guest cookies browsers send.
2. In Cloudflare, add a **published application** on the existing tunnel for the new hostname. Set the HTTP origin service to `http://banterbox-ui.banterbox.svc.cluster.local:3000`. This address assumes the release and namespace are both `banterbox` and the connector can resolve cluster DNS. Cloudflare serves the browser over HTTPS.
3. In your machine values, set `ui.enabled: true`, `ui.origin: https://banterbox.example.com`, `ui.ingress.enabled: false`, and `api.ingress.enabled: false`. Set `api.clientOrigins` to the actual HTTPS UI origin. Apply the ConfigMap and reconcile the release as described above. The UI calls the API through the private Kubernetes Service.
4. Open the public hostname in two browser profiles. Join, exchange a live message, reload, and verify each guest's identity persists. Confirm the tunnel's only new public route points to the UI. A connector outside the cluster needs a reachable origin instead of a cluster DNS name.

If your existing tunnel already sends application hostnames to `http://traefik.kube-system.svc.cluster.local:80`, you can reuse that path. Enable only the UI Ingress, set its host to the new hostname, preserve that Host header through the tunnel, and configure the TLS secret required by the chart. Verify your Traefik entrypoint accepts the tunnel's origin protocol without redirect loops. The direct-to-Service route above avoids this extra hop.

## Pause or recover

Run `flux suspend helmrelease banterbox -n banterbox` to pause upgrades. Capture the failed revision and events with `kubectl describe helmrelease banterbox -n banterbox` and inspect pod logs. A failed app rollout can have already migrated SQLite. Check compatibility before rolling workloads back. Use the backup and restore procedure if the older release needs the earlier schema.

For a compatible rollback, keep Flux suspended and use `helm rollback banterbox REVISION -n banterbox --wait` with a known-good Helm history revision. Keep reconciliation paused until a fixed main release is available, or pin the source to a known-good published chart version before resuming. For a pin, replace the entire selector:

```bash
read -rp 'Known-good chart version: ' good_version
kubectl -n banterbox patch ocirepository banterbox --type=json \
  -p "[{\"op\":\"replace\",\"path\":\"/spec/ref\",\"value\":{\"tag\":\"$good_version\"}}]"
flux reconcile source oci banterbox -n banterbox
flux resume helmrelease banterbox -n banterbox
```

To follow main again, replace `/spec/ref` with `{"semver":">=1.0.0 <2.0.0"}` and reconcile the source. Keep the HelmRelease in place when pausing; deleting it can uninstall the release.
