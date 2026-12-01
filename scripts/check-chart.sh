#!/usr/bin/env bash
set -euo pipefail

chart=deploy/helm/banterbox
common=deploy/values/ci.yaml
self_hosted=deploy/values/self-hosted.yaml
external_ui=deploy/values/external-ui.yaml
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT

for profile in "$self_hosted" "$external_ui"; do
  helm lint "$chart" --strict -f "$common" -f "$profile"
  helm template banterbox "$chart" -f "$common" -f "$profile" \
    --show-only templates/api.yaml --show-only templates/database.yaml > "$scratch/${profile##*/}"
done
diff -u "$scratch/self-hosted.yaml" "$scratch/external-ui.yaml"

helm template banterbox "$chart" -f "$common" -f "$self_hosted" \
  --show-only templates/ui.yaml > "$scratch/ui.yaml"
for kind in Deployment Service Ingress; do
  grep -Eq "^kind: $kind\$" "$scratch/ui.yaml"
done

helm template banterbox "$chart" -f "$common" -f "$external_ui" \
  --set-string ui.image.repository= --set-string ui.image.tag= > "$scratch/external.yaml"
if grep -Eq '^  name: banterbox-ui$' "$scratch/external.yaml"; then
  echo "The external-UI profile rendered a UI resource" >&2
  exit 1
fi

helm template banterbox "$chart" -f "$common" -f "$external_ui" \
  --set database.persistence.existingClaim=existing-history > "$scratch/existing.yaml"
grep -Eq 'claimName: "existing-history"' "$scratch/existing.yaml"
if grep -Eq '^kind: PersistentVolumeClaim$' "$scratch/existing.yaml"; then
  echo "The chart created a volume claim alongside the existing claim" >&2
  exit 1
fi

if helm template banterbox "$chart" -f "$common" -f "$external_ui" \
  --set api.replicas=1 --set api.auth.provider=stub > "$scratch/stub.log" 2>&1; then
  echo "The chart accepted stub auth for a running API" >&2
  exit 1
fi
grep -Eq 'loopback auth stub cannot serve a production Helm deployment' "$scratch/stub.log"

if helm template banterbox "$chart" -f "$common" --set api.replicas=2 > "$scratch/replicas.log" 2>&1; then
  echo "Expected the chart to reject multiple API replicas" >&2
  exit 1
fi
grep -q replicas "$scratch/replicas.log"

helm template banterbox "$chart" -f "$common" --set database.persistence.storageClass=null --set-string ui.origin= > "$scratch/default.yaml"
if grep -q 'storageClassName:' "$scratch/default.yaml"; then
  echo "Expected Kubernetes to select the default storage class" >&2
  exit 1
fi
grep -Fq 'value: "https://chat.example.test"' "$scratch/default.yaml"
grep -Fq 'value: "http://banterbox-api:8080"' "$scratch/ui.yaml"
grep -Fq 'value: "http://127.0.0.1:3320"' "$scratch/ui.yaml"

helm template banterbox "$chart" -f "$common" --set api.ingress.enabled=false \
  --set ui.themeSwitcherEnabled=false --show-only templates/ui.yaml > "$scratch/private-api.yaml"
grep -Fq 'value: "http://banterbox-api:8080"' "$scratch/private-api.yaml"
grep -A1 'name: THEME_SWITCHER_ENABLED' "$scratch/private-api.yaml" | grep -Fq 'value: "false"'

if helm template banterbox "$chart" -f "$common" --set-string ui.enabled=false > "$scratch/enabled.log" 2>&1; then
  echo "Expected a string UI toggle to fail validation" >&2
  exit 1
fi
grep -q enabled "$scratch/enabled.log"

echo "Verified both profiles, matching backend manifests, and the production auth guard."
