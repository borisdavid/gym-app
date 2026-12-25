#!/usr/bin/env bash
# À lancer une fois dans Google Cloud Shell. Donne à l'action GitHub « Sauvegarde », depuis la branche main
# de ce dépôt seulement, le droit de lire la base. Aucun mot de passe ni clé n'est créé. Peut être relancé.
set -euo pipefail
PROJECT=gym-app-cb8d4
NUMBER=7719604033
REPO_ID=1511438296   # borisdavid/gym-app
SA=sauvegarde@$PROJECT.iam.gserviceaccount.com
export CLOUDSDK_CORE_PROJECT=$PROJECT CLOUDSDK_CORE_DISABLE_PROMPTS=1

echo "1/4 Services Google"
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com firestore.googleapis.com

echo "2/4 Compte en lecture seule"
gcloud iam service-accounts describe "$SA" >/dev/null 2>&1 ||
  gcloud iam service-accounts create sauvegarde --display-name="Sauvegarde quotidienne"
# Un compte tout neuf met parfois quelques secondes à être reconnu.
for i in 1 2 3 4 5 6; do
  gcloud projects add-iam-policy-binding $PROJECT --member="serviceAccount:$SA" \
    --role=roles/datastore.viewer --condition=None >/dev/null && break
  [ $i -lt 6 ] || exit 1
  sleep 10
done

echo "3/4 Lien avec GitHub"
gcloud iam workload-identity-pools describe github --location=global >/dev/null 2>&1 ||
  gcloud iam workload-identity-pools create github --location=global --display-name="GitHub"
gcloud iam workload-identity-pools providers describe gym-app --location=global --workload-identity-pool=github >/dev/null 2>&1 ||
  gcloud iam workload-identity-pools providers create-oidc gym-app --location=global --workload-identity-pool=github \
    --issuer-uri=https://token.actions.githubusercontent.com \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id" \
    --attribute-condition="assertion.repository_id == '$REPO_ID' && assertion.ref == 'refs/heads/main'"

echo "4/4 Autorisation"
gcloud iam service-accounts add-iam-policy-binding "$SA" --role=roles/iam.workloadIdentityUser --condition=None \
  --member="principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/github/attribute.repository_id/$REPO_ID" >/dev/null

echo "C'est prêt."
