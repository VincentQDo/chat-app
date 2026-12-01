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

database_request() {
  kubectl -n "$namespace" exec deployment/banterbox-db -- node -e '
    const assert = require("node:assert/strict");
    const headers = {"x-api-key": process.env.API_KEY, "content-type": "application/json"};
    async function main() {
      const create = process.argv[1] === "create";
      const response = await fetch("http://127.0.0.1:8000/messages", create ? {
        method: "POST", headers, body: JSON.stringify({
          messageId: "deployment-smoke", roomId: "global", userId: "deployment-test",
          authorDisplayName: "Deployment Test", content: "Persistent message"
        })
      } : {headers});
      assert.ok(response.ok, `Database responded with ${response.status}`);
      const body = await response.json();
      const message = create ? body : body.find(({messageId}) => messageId === "deployment-smoke");
      assert.equal(message?.content, "Persistent message");
    }
    main().catch(error => { console.error(error.message); process.exitCode = 1; });
  ' "$1"
}

backend_identity() {
  kubectl -n "$namespace" get deployment/banterbox-db deployment/banterbox-api pvc/banterbox-db-data \
    -o jsonpath='{range .items[*]}{.kind}/{.metadata.name} {.metadata.uid} {.metadata.generation}{"\n"}{end}'
  kubectl -n "$namespace" get pods -l app.kubernetes.io/component=database \
    -o jsonpath='{.items[0].metadata.uid}'
}

kubectl create namespace "$namespace"
kubectl label namespace "$namespace" pod-security.kubernetes.io/enforce=restricted
kubectl -n "$namespace" create secret generic banterbox-api-key --from-literal=API_KEY=deployment-test
deploy self-hosted
database_request create

kubectl -n "$namespace" rollout restart deployment/banterbox-db
kubectl -n "$namespace" rollout status deployment/banterbox-db --timeout=120s
database_request read
identity=$(backend_identity)

deploy external-ui
ui_resources=$(kubectl -n "$namespace" get deployments,services,ingresses \
  -l app.kubernetes.io/component=ui -o name)
test -z "$ui_resources"
test "$(backend_identity)" = "$identity"
database_request read

deploy self-hosted
kubectl -n "$namespace" rollout status deployment/banterbox-ui --timeout=120s
test "$(backend_identity)" = "$identity"
database_request read

echo "SQLite data survived a pod restart and switching the UI off and on."
