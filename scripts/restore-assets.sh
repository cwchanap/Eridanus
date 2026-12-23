#!/bin/sh
# Fetches public/assets (DVC, see README "Game assets") for a build machine.
# Runs before every `bun run build`, so a build without the art fails instead
# of deploying a broken game. Does nothing when the assets are already there.
set -eu

if [ -n "$(ls -A public/assets 2>/dev/null)" ]; then exit 0; fi

if [ -z "${GDRIVE_CREDENTIALS_DATA:-}" ]; then
  echo 'public/assets is missing. Locally, run `dvc pull`.' >&2
  echo 'On a build machine, set the GDRIVE_CREDENTIALS_DATA secret (README, "Game assets").' >&2
  exit 1
fi

# pyOpenSSL is pinned because newer resolutions break dvc-gdrive.
dvc() {
  uvx --python 3.12 --from dvc==3.67.1 --with dvc-gdrive==3.0.1 --with pyOpenSSL==24.2.1 dvc "$@"
}
dvc remote modify --local gdrive_storage gdrive_use_service_account true
dvc pull </dev/null
