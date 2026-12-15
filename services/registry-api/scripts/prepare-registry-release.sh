#!/usr/bin/env bash
# Build an exact Git revision into an offline candidate bundle. No deployment.
set -euo pipefail
umask 077
if [[ $# != 1 || -e "$1" || -L "$1" ]]; then
  echo 'Usage: prepare-registry-release.sh NEW_OUTPUT_DIRECTORY' >&2
  exit 2
fi
root="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
revision="$(git -C "$root" rev-parse HEAD)"
[[ "$revision" =~ ^[0-9a-f]{40}$ ]]
output="$(realpath -m -- "$1")"
mkdir -m 700 -- "$output"
temporary="$(mktemp -d)"
trap 'rm -rf -- "$temporary"' EXIT
# Export committed bytes only; exclude working-tree secrets and untracked files.
# Preserve Git archive read/traverse modes inside the private temporary root.
# The process umask protects the delivered bundle, not files copied into the image.
git -C "$root" -c tar.umask=0022 archive "$revision" services/registry-api docs/registry/OPERATIONS.md | tar --extract --same-permissions --file=- --directory="$temporary"
src="$temporary/services/registry-api"
image="sims-mod-health-registry:$revision"
docker build --label "org.opencontainers.image.revision=$revision" --tag "$image" "$src"
[[ "$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$image")" == linux/amd64 ]]
[[ "$(docker image inspect --format '{{.Config.User}}' "$image")" == 10001 ]]
[[ "$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")" == "$revision" ]]
docker run --rm --network none --read-only "$image" python -c 'from pathlib import Path; import os; assert os.getuid() == 10001; assert Path("/app/alembic.ini").is_file(); Path("/app/alembic.ini").read_text(); Path("/app/migrations/env.py").read_text(); Path("/app/app/data/game_patch_history.json").read_text()'
docker run --rm --network none --read-only "$image" alembic heads
image_id="$(docker image inspect --format '{{.Id}}' "$image")"
docker save "$image" | gzip -1 > "$output/registry-image.tar.gz"
gzip -t "$output/registry-image.tar.gz"
# One shared app image for API, migration, seed and operator CLI.
[[ "$(grep -c '^  build: \.$' "$src/compose.yaml")" == 1 ]]
sed "s|^  build: \.$|  image: $image\n  pull_policy: never|" "$src/compose.yaml" > "$output/compose.yaml"
mkdir -m 700 "$output/scripts"
cp -- "$src/scripts/backup-registry.sh" "$src/scripts/preflight-registry.py" "$output/scripts/"
cp -- "$src/.env.example" "$output/.env.example"
cp -- "$temporary/docs/registry/OPERATIONS.md" "$output/OPERATIONS.md"
cp -- "$src/app/data/game_patch_history.json" "$output/game_patch_history.json"
python3 - "$output" "$revision" "$image" "$image_id" <<'PY'
import json
from pathlib import Path
import sys
out, revision, image, image_id = sys.argv[1:]
root = Path(out)
catalog = json.loads((root / "game_patch_history.json").read_text())
(root / "release.json").write_text(json.dumps({
    "status": "candidate",
    "revision": revision,
    "image": image,
    "image_id": image_id,
    "platform": "linux/amd64",
    "catalog_version": catalog["catalog_version"],
    "publisher_builds": len(catalog["official_builds"]),
}, indent=2) + "\n")
PY
(cd "$output" && sha256sum registry-image.tar.gz compose.yaml scripts/backup-registry.sh scripts/preflight-registry.py .env.example OPERATIONS.md game_patch_history.json release.json > SHA256SUMS)
echo "REGISTRY_CANDIDATE_PREPARED revision=$revision"
