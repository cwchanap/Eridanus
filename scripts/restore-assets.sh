#!/bin/sh
# Fetches public/assets (DVC, see README "Game assets") for a build machine.
# Runs before every `bun run build`, so a build without the art fails instead
# of deploying a broken game. Assets already there are kept, once `dvc` (when
# installed) agrees that they match public/assets.dvc.
set -eu

if [ -n "$(ls -A public/assets 2>/dev/null)" ]; then
  # Git moves public/assets.dvc between commits but leaves the ignored files.
  if command -v dvc >/dev/null && ! dvc status -q public/assets.dvc; then
    # An empty DVC cache fails this too, even with the right files, so show why.
    echo 'DVC could not verify public/assets against public/assets.dvc:' >&2
    dvc status public/assets.dvc >&2 || true
    echo 'Run `dvc pull` to get the current files, or `dvc add public/assets` to keep your edits.' >&2
    exit 1
  fi
  exit 0
fi

if [ -z "${GDRIVE_CREDENTIALS_DATA:-}" ]; then
  echo 'public/assets is missing. Locally, run `dvc pull`.' >&2
  echo 'On a build machine, set the GDRIVE_CREDENTIALS_DATA secret (README, "Game assets").' >&2
  exit 1
fi

# gdrive_ci is the same folder as the default remote, read as the service account.
# pyOpenSSL is pinned because newer resolutions break dvc-gdrive.
uvx --python 3.12 --from dvc==3.67.1 --with dvc-gdrive==3.0.1 --with pyOpenSSL==24.2.1 \
  dvc pull -r gdrive_ci </dev/null
