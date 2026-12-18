#!/bin/bash
# The daily post, off the Mac (lane RENDER-CLOUD): Cloud Run jobs that run render-worker/social/post-daily.mjs against the
# queue in the bucket (gs://animaldex-android-render/social-queue/<queue>/NNN-slug/). The credentials are Secret Manager
# secrets (names social-*, project animaldex-android) mounted as environment variables; nothing is printed.
#
#   bash infra/render/deploy-social-job.sh <image sha> [dry|live]
#
#   dry   jobs ark-social-dry-<queue>: --dry-run (health check from Cloud Run, the next item resolved and checked against the
#         share log, captions printed, NOTHING posted, nothing in the bucket changed). Safe beside the Mac's jobs.
#   live  jobs ark-social-post-<queue> + Cloud Scheduler 19:00 WIB (ark-story) and 12:00 WIB (app-promo). Create it ONLY at the
#         cut-over, after the Mac's launchd jobs are unloaded (two posters would each post a different item on one day).
set -euo pipefail
P=animaldex-android
R=asia-northeast3
SHA=${1:?image sha}
MODE=${2:-dry}
IMG=asia-northeast3-docker.pkg.dev/$P/ark-render/render:sha-$SHA
SB=https://wwhsdzpczekgdlobwaej.supabase.co
SECRETS="SOCIAL_TOKEN_ENCRYPTION_KEY=social-token-encryption-key:latest,SUPPORT_ADMIN_SESSION_SECRET=social-admin-session-secret:latest,YOUTUBE_OAUTH_CLIENT_ID=social-youtube-client-id:latest,YOUTUBE_OAUTH_CLIENT_SECRET=social-youtube-client-secret:latest,INSTAGRAM_APP_ID=social-instagram-app-id:latest,INSTAGRAM_APP_SECRET=social-instagram-app-secret:latest,FACEBOOK_APP_ID=social-facebook-app-id:latest,FACEBOOK_APP_SECRET=social-facebook-app-secret:latest,ZERNIO_API_KEY=social-zernio-api-key:latest,ZERNIO_TIKTOK_ACCOUNT_ID=social-zernio-tiktok-account-id:latest,SUPABASE_SERVICE_ROLE_KEY=supabase-service-role:latest"
ENVV="SUPABASE_URL=$SB,NEXT_PUBLIC_SUPABASE_URL=$SB,CANONICAL_URL=https://animaldex.app,SOCIAL_BUCKET=animaldex-android-render,GIT_SHA=$SHA"
mk() {  # <job name> <queue> <extra arg or ''>
  local name=$1 q=$2 extra=${3:-}
  local args="render-worker/social/post-daily.mjs,$q${extra:+,$extra}"
  if gcloud run jobs describe "$name" --project=$P --region=$R >/dev/null 2>&1; then OP=update; else OP=create; fi
  gcloud run jobs $OP "$name" --project=$P --region=$R --image="$IMG" --service-account=ark-social@$P.iam.gserviceaccount.com \
    --cpu=2 --memory=4Gi --max-retries=0 --task-timeout=3600 --command=node --args="$args" \
    --set-env-vars="$ENVV" --set-secrets="$SECRETS" >/dev/null
  echo "job $name ($q ${extra:-live})"
}
gcloud storage buckets add-iam-policy-binding gs://animaldex-android-render --member="serviceAccount:ark-social@$P.iam.gserviceaccount.com" --role=roles/storage.objectAdmin >/dev/null
if [ "$MODE" = dry ]; then
  mk ark-social-dry-ark-story ark-story --dry-run
  mk ark-social-dry-app-promo app-promo --dry-run
else
  mk ark-social-post-ark-story ark-story
  mk ark-social-post-app-promo app-promo
  SCHED=ark-render-sched@$P.iam.gserviceaccount.com
  for pair in "ark-social-post-ark-story 0 19" "ark-social-post-app-promo 0 12"; do
    set -- $pair
    URI="https://run.googleapis.com/v2/projects/$P/locations/$R/jobs/$1:run"
    if gcloud scheduler jobs describe "$1-cron" --project=$P --location=$R >/dev/null 2>&1; then SOP=update; else SOP=create; fi
    gcloud scheduler jobs $SOP http "$1-cron" --project=$P --location=$R --schedule="$2 $3 * * *" --time-zone=Asia/Jakarta \
      --uri="$URI" --http-method=POST --oauth-service-account-email=$SCHED --attempt-deadline=180s --max-retry-attempts=0 >/dev/null
    echo "cron $1-cron  $2 $3 Asia/Jakarta"
  done
fi
