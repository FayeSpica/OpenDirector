# Docker on Linux x86-64

Use Docker Engine 28+ with Compose v2 or newer on a trusted, single-user host. From a clean checkout, choose a fresh private volume name. No user folders are mounted.

```sh
docker compose build
docker volume create opendirector-workspace
docker compose up -d --no-build --wait
docker compose logs --tail 40
```

Open http://127.0.0.1:18080 in Chrome or Edge. For a remote host, forward the port with `ssh -N -L 18080:127.0.0.1:18080 user@host`. Keep the browser open during MP4 rendering. Do not expose this local service to the network or attach untrusted containers. Set OPENDIRECTOR_PORT to change the host port.

The external volume stores projects and private settings under /data as UID 10001. If startup fails, check port conflicts, volume ownership and free space. Never point it at your photo library. For offline installation transfer compose.yaml and the output of `docker save opendirector:local -o image.tar`, then use `docker load -i image.tar` instead of building.

Before upgrading, stop with `docker compose down`, snapshot the volume and retain the previous image tag. Set OPENDIRECTOR_IMAGE and OPENDIRECTOR_VOLUME in .env to select the new image and existing volume. Start with the command above. To roll back, restore the snapshot into a separate volume preserving ownership and select the old image and restored volume. Compose down retains this external volume.

### Upgrade and restore

Run these examples in the Compose directory with the default volume and image names. Substitute the actual names for a customized install. Use a new backup filename and an unused restore volume each time. Keep the archive private because it includes credentials. Allow space for both copies.

```sh
set -eu
umask 077
docker compose down
docker image tag opendirector:local opendirector:before-upgrade
test ! -e workspace.tar
docker run --rm --network none -v opendirector-workspace:/data:ro opendirector:before-upgrade tar -C /data -cf - . > workspace.tar
tar -tf workspace.tar >/dev/null
docker compose build
docker compose up -d --no-build --wait
```

Before rebuilding, switch to the desired source revision. For a rollback, keep the upgraded volume intact. Start from the matching backup and confirm that your project opens before resuming work.

```sh
set -eu
docker compose down
if docker volume inspect opendirector-restored >/dev/null 2>&1; then exit 1; fi
docker volume create opendirector-restored
docker run --rm -i --network none -v opendirector-restored:/data opendirector:before-upgrade tar -C /data -xf - < workspace.tar
export OPENDIRECTOR_IMAGE=opendirector:before-upgrade OPENDIRECTOR_VOLUME=opendirector-restored
docker compose up -d --no-build --wait
```

Persist both exported values in the Compose directory's .env before opening a new shell. Use `docker compose logs --tail 40` and `docker volume inspect opendirector-workspace` to diagnose startup failures. For missing storage, reconnect the original volume. For access errors check UID 10001 on the dedicated volume. For a full disk free space on the Docker host, then restart and check the last saved revision before retrying. Never initialize an empty replacement for a missing library.
