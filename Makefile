# Run RPaaS in the local kind cluster (see deploy/ and the README's "Kubernetes" section).
#   make deploy         build images → load into kind → create secrets → apply → wait
#   make port-forward   open http://localhost:8101
#   make undeploy       delete everything, data included

KIND_CLUSTER ?= learn
NS           := rpaas
VERSION      := 1.5.2
IMAGE        := rpaas:$(VERSION)
MOCK_IMAGE   := rpaas-servicenow-mock:$(VERSION)
LOCAL_PORT   ?= 8101

.PHONY: images kind-load secrets deploy status port-forward undeploy

images:
	docker build -t $(IMAGE) .
	docker build -t $(MOCK_IMAGE) servicenow-mock

kind-load: images
	kind load docker-image $(IMAGE) $(MOCK_IMAGE) --name $(KIND_CLUSTER)

## Random passwords and keys, created once. Not regenerated on later runs: Postgres keeps the first password.
secrets:
	@kubectl apply -f deploy/00-namespace.yaml >/dev/null
	@if kubectl -n $(NS) get secret rpaas-secrets >/dev/null 2>&1; then echo "secret/rpaas-secrets exists, keeping it"; else \
	  kubectl -n $(NS) create secret generic rpaas-secrets \
	    --from-literal=POSTGRES_PASSWORD=$$(openssl rand -hex 24) \
	    --from-literal=SESSION_SECRET=$$(openssl rand -hex 32) \
	    --from-literal=SN_CLIENT_ID=rpaas-client \
	    --from-literal=SN_CLIENT_SECRET=$$(openssl rand -hex 24) \
	    --from-literal=SN_WEBHOOK_SECRET=$$(openssl rand -hex 24); fi

deploy: kind-load secrets
	@# Same image tag after a rebuild: if RPaaS was already running, restart it so the pods pick up the new image.
	@existed=$$(kubectl -n $(NS) get deploy/rpaas -o name 2>/dev/null); \
	  kubectl apply -f deploy/ && \
	  if [ -n "$$existed" ]; then kubectl -n $(NS) rollout restart deploy/rpaas deploy/servicenow-mock; fi
	kubectl -n $(NS) rollout status statefulset/postgres --timeout=180s
	kubectl -n $(NS) rollout status deploy/servicenow-mock --timeout=180s
	kubectl -n $(NS) rollout status deploy/rpaas --timeout=180s
	@echo "Now: make port-forward  ->  http://localhost:$(LOCAL_PORT)"

status:
	kubectl -n $(NS) get pods,svc,pvc -o wide

port-forward:
	kubectl -n $(NS) port-forward svc/rpaas $(LOCAL_PORT):4000

undeploy:
	kubectl delete namespace $(NS) --ignore-not-found
