# Docker 部署（Linux x86-64）

在可信的单用户主机使用 Docker Engine 28 及以上版本和 Compose v2 或更新版本。从干净检出目录执行以下命令，首次使用请确认卷名未被占用。默认不挂载任何用户目录。

```sh
docker compose build
docker volume create opendirector-workspace
docker compose up -d --no-build --wait
docker compose logs --tail 40
```

用 Chrome 或 Edge 打开 http://127.0.0.1:18080 。远程主机通过 `ssh -N -L 18080:127.0.0.1:18080 user@host` 转发端口。合成 MP4 期间保持浏览器打开。服务仅供本机使用，禁止对外开放或接入不可信容器。端口冲突时设置 OPENDIRECTOR_PORT。

工程和私有设置由 UID 10001 写入独立卷 /data。启动失败时检查端口、卷属主和剩余空间。不要将卷指向原始相册。离线安装时传输 compose.yaml 和 `docker save opendirector:local -o image.tar` 的产物，使用 `docker load -i image.tar` 代替构建。

升级前执行 `docker compose down` 停止服务，备份卷并保留旧镜像标签。在 .env 中设置 OPENDIRECTOR_IMAGE 和 OPENDIRECTOR_VOLUME 选择新镜像和原卷，再按上文启动。回退时将快照恢复到独立卷，保持原属主，选择旧镜像和恢复卷启动。Compose 停止并移除容器后仍保留外部卷。

### 升级与恢复

以下命令在 Compose 目录执行，使用默认镜像名和卷名。自定义部署请替换为实际名称。每次使用新的备份文件名和未占用的恢复卷名。备份包含凭据，请妥善保管并预留两份数据的空间。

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

重新构建前切换到目标版本的源码。回退时保留升级后的卷，从匹配的备份恢复，确认工程可以打开后再继续编辑。

```sh
set -eu
docker compose down
if docker volume inspect opendirector-restored >/dev/null 2>&1; then exit 1; fi
docker volume create opendirector-restored
docker run --rm -i --network none -v opendirector-restored:/data opendirector:before-upgrade tar -C /data -xf - < workspace.tar
export OPENDIRECTOR_IMAGE=opendirector:before-upgrade OPENDIRECTOR_VOLUME=opendirector-restored
docker compose up -d --no-build --wait
```

换终端前将两个导出值写入 Compose 目录的 .env。启动失败时用 `docker compose logs --tail 40` 和 `docker volume inspect opendirector-workspace` 排查。卷丢失时重新接入原卷，禁止用新空卷代替。权限不足时检查专用卷的 UID 10001 写权限。磁盘满时先清理 Docker 主机空间，再重启服务并核对上次保存的版本后重试。
