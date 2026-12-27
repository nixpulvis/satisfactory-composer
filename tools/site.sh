#!/usr/bin/env bash
# Builds more than one commit into one site: bash tools/site.sh <list> <folder>
#
# Each line of the list has a folder of the site and a commit. The first one is the app itself, and it has to build. If a preview does not
# build, the site goes without it.
set -euo pipefail
list=$(realpath "$1")
mkdir -p "$2"
site=$(realpath "$2")
work=$(mktemp -d)
previews=
while read -r folder sha <&3; do
  if (
    git worktree add --detach "$work/app" "$sha" &&
      cd "$work/app" &&
      npm ci &&
      npm run build
  ); then
    mkdir -p "$site/$folder"
    cp -r "$work/app/dist/." "$site/$folder/"
    [ "$folder" = . ] || previews+=" $folder@$sha"
  elif [ "$folder" = . ]; then
    exit 1
  else
    echo "::warning::$folder does not build, thus it has no preview"
  fi
  git worktree remove --force "$work/app" || true
done 3<"$list"
echo "previews=${previews# }" >>"${GITHUB_OUTPUT:-/dev/stdout}"
