#!/bin/bash
# The 48 h shadow (lane RENDER-CLOUD): a Cloud Run JOB that mirrors the Mac's work read-only and renders it under shadow/
# (never the served path), plus the Cloud Scheduler cron that starts it. A job is billed only while it runs (no idle minutes).
#
#   bash infra/render/deploy-shadow-job.sh <image sha, 12 chars> [gpu|cpu] [cron]
#
#   gpu   NVIDIA L4, ARK_GL=egl, region asia-southeast1 (Cloud Run offers GPUs in neither Seoul nor Tokyo)   [default]
#   cpu   4 vCPU / 16 GiB SwiftShader in asia-northeast3 (measured: too slow for the Ark scene, kept for the record)
#   cron  default "0 2,8,14,20 * * *" (UTC): four runs a day; each plans the moment picks once, films them, and exits
# Run it now by hand:  gcloud run jobs execute ark-render-shadow --region <region> --project animaldex-android
# Pause / stop the shadow:  gcloud scheduler jobs pause ark-render-shadow-cron --location asia-northeast3 --project animaldex-android
set -euo pipefail
P=animaldex-android
SHA=${1:?image sha (12 chars)}
KIND=${2:-gpu}
CRON=${3:-0 2,8,14,20 * * *}
SB=https://wwhsdzpczekgdlobwaej.supabase.co
BUCKET=animaldex-android-render
IMG=asia-northeast3-docker.pkg.dev/$P/ark-render/render:sha-$SHA
if [ "$KIND" = gpu ]; then
  R=asia-southeast1
  GPU=(--gpu=1 --gpu-type=nvidia-l4 --no-gpu-zonal-redundancy)
  ENVV="ARK_GL=egl,NVIDIA_DRIVER_CAPABILITIES=all,RENDER_PRICE_PER_SECOND=0.000306"
else
  R=asia-northeast3
  GPU=()
  ENVV="ARK_GL=swiftshader,RENDER_PRICE_PER_SECOND=0.000136"
fi
JOB=ark-render-shadow
if gcloud run jobs describe $JOB --project=$P --region=$R >/dev/null 2>&1; then OP=update; else OP=create; fi
gcloud run jobs $OP $JOB --project=$P --region=$R --image="$IMG" \
  --service-account=ark-render@$P.iam.gserviceaccount.com \
  --cpu=4 --memory=16Gi "${GPU[@]}" --max-retries=0 --task-timeout=3000 \
  --command=node --args=render-worker/worker.mjs,drain \
  --set-env-vars="RENDER_QUEUE=mirror,RENDER_BUCKET=$BUCKET,SUPABASE_URL=$SB,GIT_SHA=$SHA,GOOGLE_CLOUD_PROJECT=$P,RENDER_DAILY_BUDGET_USD=3,RENDER_HARD_CAP_USD=6,RENDER_BATCH=6,$ENVV" \
  --set-secrets=SUPABASE_SERVICE_ROLE_KEY=supabase-service-role:latest
# The cron: Cloud Scheduler calls the Cloud Run Admin API's jobs:run with the scheduler service account.
SCHED=ark-render-sched@$P.iam.gserviceaccount.com
gcloud iam service-accounts describe $SCHED --project=$P >/dev/null 2>&1 || gcloud iam service-accounts create ark-render-sched --display-name="Cloud Scheduler starts the render jobs" --project=$P
gcloud projects add-iam-policy-binding $P --member="serviceAccount:$SCHED" --role=roles/run.invoker --condition=None >/dev/null
URI="https://run.googleapis.com/v2/projects/$P/locations/$R/jobs/$JOB:run"
if gcloud scheduler jobs describe $JOB-cron --project=$P --location=asia-northeast3 >/dev/null 2>&1; then SOP=update; else SOP=create; fi
gcloud scheduler jobs $SOP http $JOB-cron --project=$P --location=asia-northeast3 --schedule="$CRON" --time-zone=UTC \
  --uri="$URI" --http-method=POST --oauth-service-account-email=$SCHED --attempt-deadline=180s --max-retry-attempts=0 >/dev/null
echo "job $JOB in $R ($KIND, image sha-$SHA); cron $JOB-cron '$CRON' (UTC)"
