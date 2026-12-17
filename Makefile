# Run RPaaS in the local kind cluster (see deploy/ and the README's "Kubernetes" section).
# ENV picks the environment (default dev): namespace infra-$(ENV), shared with PGaas; manifests deploy/overlays/$(ENV)/.
#   make pgaas-token    store the app token a PGaas admin issued (once; asks for it, does not echo it)
#   make deploy         build images → load into kind → create secrets → apply → wait (the database comes from PGaas)
#   make port-forward   open http://localhost:8101
#   make undeploy       delete RPaaS, the mock and their data (the shared namespace and the database in PGaas stay)

KIND_CLUSTER ?= learn
ENV          ?= dev
NS           := infra-$(ENV)
OVERLAY      := deploy/overlays/$(ENV)
# Stop early on an environment without an overlay (make deploy ENV=stage).
ifeq ($(wildcard $(OVERLAY)/kustomization.yaml),)
$(error No overlay for ENV=$(ENV): see deploy/overlays/)
endif
VERSION      := 2.2.0
IMAGE        := rpaas:$(VERSION)
MOCK_IMAGE   := rpaas-servicenow-mock:$(VERSION)
# Local port (dev is the only environment).
LOCAL_PORT   ?= 8101
SHELL        := /bin/bash

.PHONY: images kind-load secrets pgaas-token check-token heimdall-secret deploy status port-forward undeploy

images:
	docker build -t $(IMAGE) .
	docker build -t $(MOCK_IMAGE) servicenow-mock

kind-load: images
	kind load docker-image $(IMAGE) $(MOCK_IMAGE) --name $(KIND_CLUSTER)

## Random keys, created once and not regenerated (that would sign everyone out). The database password is not
## here: it comes from PGaas (Secret rpaas-db).
secrets:
	@kubectl apply -f $(OVERLAY)/namespace.yaml >/dev/null
	@if kubectl -n $(NS) get secret rpaas-secrets >/dev/null 2>&1; then echo "secret/rpaas-secrets exists, keeping it"; else \
	  kubectl -n $(NS) create secret generic rpaas-secrets \
	    --from-literal=SESSION_SECRET=$$(openssl rand -hex 32) \
	    --from-literal=SN_CLIENT_ID=rpaas-client \
	    --from-literal=SN_CLIENT_SECRET=$$(openssl rand -hex 24) \
	    --from-literal=SN_WEBHOOK_SECRET=$$(openssl rand -hex 24); fi

## The token from PGaas → Registry → rpaas/dev → issue token. pgaas-agent uses it to ask for the database.
pgaas-token:
	@kubectl apply -f $(OVERLAY)/namespace.yaml >/dev/null
	@printf "PGaas app token for rpaas/$(ENV): "; stty -echo 2>/dev/null; read token; stty echo 2>/dev/null; echo; \
	  test -n "$$token" || { echo "no token given"; exit 1; }; \
	  kubectl -n $(NS) create secret generic rpaas-pgaas-token --from-literal=PGAAS_TOKEN="$$token" \
	    --dry-run=client -o yaml | kubectl apply -f - >/dev/null && echo "secret/rpaas-pgaas-token saved"
	@kubectl -n $(NS) rollout restart deploy/rpaas >/dev/null 2>&1 || true

## The client secret Heimdall showed once when the app "rpaas" was registered (Heimdall → My apps).
heimdall-secret:
	@kubectl apply -f $(OVERLAY)/namespace.yaml >/dev/null
	@printf "Heimdall client secret for rpaas: "; stty -echo 2>/dev/null; read secret; stty echo 2>/dev/null; echo; \
	  test -n "$$secret" || { echo "no secret given"; exit 1; }; \
	  kubectl -n $(NS) create secret generic rpaas-heimdall --from-literal=HEIMDALL_CLIENT_SECRET="$$secret" \
	    --dry-run=client -o yaml | kubectl apply -f - >/dev/null && echo "secret/rpaas-heimdall saved"
	@kubectl -n $(NS) rollout restart deploy/rpaas >/dev/null 2>&1 || true

check-token:
	@kubectl -n $(NS) get secret rpaas-pgaas-token >/dev/null 2>&1 || \
	  { echo "No PGaas app token yet: ask a PGaas admin to issue one for rpaas/$(ENV), then run: make pgaas-token"; exit 1; }

deploy: kind-load secrets check-token
	@# Same image tag after a rebuild: if RPaaS was already running, restart it so the pods pick up the new image.
	@existed=$$(kubectl -n $(NS) get deploy/rpaas -o name 2>/dev/null); \
	  kubectl apply -k $(OVERLAY) && \
	  if [ -n "$$existed" ]; then kubectl -n $(NS) rollout restart deploy/rpaas deploy/servicenow-mock; fi
	@# pgaas-agent used to be a Deployment of its own; it is a sidecar in RPaaS's pod now, so the old one goes.
	@kubectl -n $(NS) delete deploy/rpaas-pgaas-agent --ignore-not-found >/dev/null
	kubectl -n $(NS) rollout status deploy/servicenow-mock --timeout=180s
	@# The pod waits for the Secret rpaas-db, which its pgaas-agent sidecar writes once PGaas sends the credentials.
	kubectl -n $(NS) rollout status deploy/rpaas --timeout=300s || \
	  { echo "Still waiting for the database: kubectl -n $(NS) logs deploy/rpaas -c pgaas-agent"; exit 1; }
	@echo "Now: make port-forward ENV=$(ENV)  ->  http://localhost:$(LOCAL_PORT)"

status:
	kubectl -n $(NS) get pods,svc,pvc -o wide
	@db=$$(kubectl -n $(NS) get secret rpaas-db -o jsonpath='{.data.PGDATABASE}' 2>/dev/null | base64 -d); \
	  echo "database: $${db:-not delivered yet (kubectl -n $(NS) logs deploy/rpaas -c pgaas-agent)}"

port-forward:
	kubectl -n $(NS) port-forward svc/rpaas $(LOCAL_PORT):4000

## The namespace is shared with the other infra apps, so only RPaaS's own objects go, volumes and keys included.
undeploy:
	kubectl -n $(NS) delete -k deploy/base --ignore-not-found
	kubectl -n $(NS) delete secret/rpaas-secrets secret/rpaas-pgaas-token secret/rpaas-db --ignore-not-found
