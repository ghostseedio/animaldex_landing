#!/bin/bash
# Deploys (or updates) the Ark render worker on Cloud Run (lane RENDER-CLOUD). Scales to zero. Idempotent.
#
#   bash infra/render/deploy-worker.sh <image sha, 12 chars> [shadow|live-db] [cpu|gpu]
#
#   shadow   RENDER_QUEUE=mirror: the 48 h shadow, read only, outputs under shadow/ (the default)
#   live-db  RENDER_QUEUE=db, RENDER_MODE=live: takes jobs from ark_render_jobs (after the migration, the switch ark_render_worker on)
#   cpu      Cloud Run in asia-northeast3 (Seoul), 4 vCPU / 16 GiB, WebGL on SwiftShader
#   gpu      Cloud Run with an NVIDIA L4 (needs a region that offers it: asia-southeast1), ARK_GL=egl, instance-based billing
# The tick: Cloud Scheduler calls POST /wake every 2 minutes (shadow cpu); a database wake (pg_net) is the live path.
set -euo pipefail
P=animaldex-android
SHA=${1:?image sha (12 chars)}
MODE=${2:-shadow}
KIND=${3:-cpu}
SB=https://wwhsdzpczekgdlobwaej.supabase.co
BUCKET=animaldex-android-render
if [ "$KIND" = gpu ]; then R=asia-southeast1; else R=asia-northeast3; fi
IMG=asia-northeast3-docker.pkg.dev/$P/ark-render/render:sha-$SHA
NAME=ark-render-$MODE-$KIND
[ "$MODE" = shadow ] && ENVQ="RENDER_QUEUE=mirror" || ENVQ="RENDER_QUEUE=db,RENDER_MODE=live"
if [ "$KIND" = gpu ]; then
  GPUARGS=(--gpu=1 --gpu-type=nvidia-l4 --no-gpu-zonal-redundancy --no-cpu-throttling --set-env-vars=ARK_GL=egl,NVIDIA_DRIVER_CAPABILITIES=all,RENDER_PRICE_PER_SECOND=0.000306)
else
  GPUARGS=(--set-env-vars=ARK_GL=swiftshader,RENDER_PRICE_PER_SECOND=0.000136)
fi
gcloud run deploy "$NAME" --project=$P --region=$R --image="$IMG" \
  --service-account=ark-render@$P.iam.gserviceaccount.com \
  --cpu=4 --memory=16Gi --concurrency=2 --min-instances=0 --max-instances=1 --timeout=3600 \
  --allow-unauthenticated \
  "${GPUARGS[@]}" \
  --update-env-vars="$ENVQ,RENDER_BUCKET=$BUCKET,SUPABASE_URL=$SB,GIT_SHA=$SHA,GOOGLE_CLOUD_PROJECT=$P,RENDER_DAILY_BUDGET_USD=3,RENDER_HARD_CAP_USD=6" \
  --set-secrets=SUPABASE_SERVICE_ROLE_KEY=supabase-service-role:latest,RENDER_WAKE_TOKEN=render-wake-token:latest
URL=$(gcloud run services describe "$NAME" --project=$P --region=$R --format='value(status.url)')
echo "service $NAME $URL"
# The tick (shadow): every 2 minutes; the worker answers {busy:true} while a cycle runs.
if [ "$MODE" = shadow ]; then
  TOKEN=$(gcloud secrets versions access latest --secret=render-wake-token --project=$P)
  if gcloud scheduler jobs describe "$NAME-tick" --project=$P --location=asia-northeast3 >/dev/null 2>&1; then OP=update; else OP=create; fi
  gcloud scheduler jobs $OP http "$NAME-tick" --project=$P --location=asia-northeast3 --schedule="*/2 * * * *" --time-zone=UTC \
    --uri="$URL/wake" --http-method=POST --headers="Authorization=Bearer $TOKEN" --attempt-deadline=1800s --max-retry-attempts=0 >/dev/null
  echo "scheduler $NAME-tick every 2 min"
fi
