#!/usr/bin/env bash
set -euo pipefail
: "${OPENDIRECTOR_IMAGE:?set a local test image}"
trap 'docker compose logs; docker compose down' EXIT
if docker run --rm --network none "$OPENDIRECTOR_IMAGE" >missing.log 2>&1; then exit 1; fi
grep 'Missing workspace volume' missing.log
docker volume create smoke-readonly
if docker run --rm --network none -v smoke-readonly:/data:ro "$OPENDIRECTOR_IMAGE" >readonly.log 2>&1; then exit 1; fi
grep 'Cannot write workspace' readonly.log
docker compose up -d
docker compose up -d --wait --wait-timeout 120
test "$(docker compose port opendirector 8000)" = 127.0.0.1:18080
curl -fsS http://127.0.0.1:18080/ | grep '/assets/'
for header in 'Host: example.invalid' 'Origin: https://example.invalid'; do
  test "$(curl -sS -o /dev/null -w '%{http_code}' -H "$header" -H 'X-OpenDirector-Request: 1' http://127.0.0.1:18080/api/health)" = 403
done
container=$(docker compose ps -q opendirector)
test "$(docker inspect --format '{{.HostConfig.ReadonlyRootfs}}' "$container")" = true
docker compose exec -T opendirector sh -ec '
  test "$(id -u)" != 0
  dd if=/dev/zero of=/tmp/media-probe bs=1M count=300
  test ! -d /data/projects'
backup_workspace() {
  container=$(docker compose ps -q opendirector)
  image=$(docker inspect --format '{{.Image}}' "$container")
  docker compose stop
  docker run --rm --network none --volumes-from "$container:ro" "$image" \
    sh -ec 'test -f /data/.opendirector/catalog.sqlite3 && tar -C /data -cf - .' > "$1"
  tar -tf "$1" | grep -x './.opendirector/catalog.sqlite3'
  docker compose up -d --no-build --force-recreate --wait --wait-timeout 120
}
backup_workspace fresh.tar
project=$(cat /proc/sys/kernel/random/uuid)
command_id=$(cat /proc/sys/kernel/random/uuid)
curl -fsS -H 'X-OpenDirector-Request: 1' -H 'Content-Type: application/json' \
  --data "{\"projectId\":\"$project\",\"commandId\":\"$command_id\",\"type\":\"project.create\",\"payload\":{\"name\":\"Docker smoke\"}}" \
  "http://127.0.0.1:18080/api/creation/projects/$project/commands"
file="projects/$project/project.json"
docker compose exec -T opendirector sha256sum "$file" > project.sum
backup_workspace with-project.tar
tar -xOf with-project.tar "./$file" | sha256sum | cut -d' ' -f1 | grep -Fx "$(cut -d' ' -f1 project.sum)"
docker compose exec -T opendirector sha256sum -c - < project.sum
docker compose exec -T opendirector python - <<'PY'
import asyncio
import subprocess
from opendirector.agent.native import bundled_engine
from opendirector.agent.runtime import runtime_available, runtime_status

subprocess.run(["ffmpeg", "-version"], check=True)
subprocess.run(["ffprobe", "-version"], check=True)
assert bundled_engine() == "pi"
assert runtime_available("default")
status = asyncio.run(runtime_status("default"))
assert status == "ready", status
PY
curl -fsS -H 'X-OpenDirector-Request: 1' http://127.0.0.1:18080/api/health

docker compose down
OPENDIRECTOR_EXTERNAL=true docker compose up -d --wait --wait-timeout 120
docker compose exec -T opendirector sha256sum -c - < project.sum
docker compose down
if OPENDIRECTOR_VOLUME=absent OPENDIRECTOR_EXTERNAL=true docker compose up -d; then exit 1; fi
if OPENDIRECTOR_VOLUME=replacement docker compose run --rm opendirector >guard.log 2>&1; then exit 1; fi
grep 'Workspace changed' guard.log
