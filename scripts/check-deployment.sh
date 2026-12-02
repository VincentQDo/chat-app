#!/usr/bin/env bash
set -euo pipefail

namespace=banterbox-ci
release=banterbox
chart=deploy/helm/banterbox
common=deploy/values/ci.yaml

deploy() {
  helm upgrade --install "$release" "$chart" --namespace "$namespace" \
    --wait --timeout 3m -f "$common" -f "deploy/values/$1.yaml"
}

verify_history() {
  printf '%s' "$fixture" | kubectl -n "$namespace" exec -i deployment/banterbox-api -- node -e '
    const assert = require("node:assert/strict");
    const { token, roomId, messageId } = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
    async function verify() {
      const response = await fetch(`http://127.0.0.1:8080/conversations/${roomId}/messages`, {
        headers: { authorization: `Bearer ${token}` }
      });
      assert.equal(response.status, 200);
      const rows = await response.json();
      assert.equal(rows.find(row => row.messageId === messageId)?.content, "Persistent message");
    }
    verify().catch(error => { console.error(error.message); process.exitCode = 1; });
  '
}

backend_identity() {
  kubectl -n "$namespace" get deployment/banterbox-api pvc/banterbox-db-data \
    -o jsonpath='{range .items[*]}{.kind}/{.metadata.name} {.metadata.uid} {.metadata.generation}{"\n"}{end}'
  kubectl -n "$namespace" get pods -l app.kubernetes.io/component=api \
    -o jsonpath='{.items[0].metadata.uid}'
}

kubectl create namespace "$namespace"
kubectl label namespace "$namespace" pod-security.kubernetes.io/enforce=restricted
deploy self-hosted
fixture=$(kubectl -n "$namespace" exec -i deployment/banterbox-ui -- node --input-type=module < scripts/seed-deployment-check.mjs)

# Simulate a slow migration by delaying the listener past the liveness budget.
kubectl -n "$namespace" patch deployment banterbox-api --type=strategic \
  -p '{"spec":{"template":{"spec":{"containers":[{"name":"api","command":["sh","-c","sleep 40 && exec node src/app.js"]}]}}}}'
kubectl -n "$namespace" rollout status deployment/banterbox-api --timeout=120s
test "$(kubectl -n "$namespace" get pods -l app.kubernetes.io/component=api -o jsonpath='{.items[0].status.containerStatuses[0].restartCount}')" = 0
verify_history
identity=$(backend_identity)

deploy external-ui
ui_resources=$(kubectl -n "$namespace" get deployments,services,ingresses \
  -l app.kubernetes.io/component=ui -o name)
test -z "$ui_resources"
test "$(backend_identity)" = "$identity"
verify_history

deploy self-hosted
kubectl -n "$namespace" rollout status deployment/banterbox-ui --timeout=120s
test "$(backend_identity)" = "$identity"
verify_history

echo "SQLite data survived a pod restart and switching the UI off and on."
