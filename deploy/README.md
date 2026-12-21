# 服务器部署：预构建镜像

本指南用于部署单用户工作台，浏览器、Windows 和鸿蒙通过同一访问密码连接实例。托管工作空间由独立账号服务管理身份与模型额度，使用对应服务的部署配置。

此目录是服务器使用者的部署入口，部署附件包含 `compose.yaml`、`compose.ai-settings.yaml`、`.env.example`、本说明和 `RELEASE-NOTES.md`，不需要源码、Node 或 npm。需要 Docker Engine 与 Docker Compose 2.24 或以上；当前支持 Linux amd64。三个镜像共用同一发布版本。

本目录对应 **v0.5.0**。配置包只含部署文件，未包含镜像。升级前请阅读[版本说明](RELEASE-NOTES.md)并按下方步骤备份和试恢复。

## 获取部署文件

下载 [v0.5.0 服务器部署配置包](https://github.com/Torry2022/study-log-workbench/releases/download/v0.5.0/study-log-server-0.5.0.zip)，对照发布页的 SHA256SUMS.txt 校验后解压。也可以使用同版本源码中的 `deploy/` 目录。不同版本的配置和镜像不能混用。

本文命令在你自己的 Linux 服务器上执行。准备 Docker Engine、Docker Compose 2.24 或以上及一个专用保存文件夹；使用已有服务器即可，无需为本项目另买服务器。先完成下面的本机检查，再配置公网访问，不接管其他网站或服务。

## 首次使用

将本目录的部署文件放入一个专用部署目录，在该目录执行后续 Compose 命令。不同实例使用不同目录和 Compose 项目名，不在其他应用目录运行。

1. 首次部署时执行 `cp -n .env.example .env`，然后编辑 `.env`。使用公开镜像时，保留默认的 `IMAGE_PREFIX` 和 `RELEASE_VERSION`。填写专用实例父目录和实例目录的绝对路径，实例目录须位于父目录内。该文件不放应用密码或 API Key。
2. 准备新的实例父目录。以下 `/srv/study-log` 必须是本项目新建的专用目录；若已存在，先核对用途及权限，不直接更改现有文件的所有权：

```sh
sudo mkdir /srv/study-log
sudo chown 1000:1000 /srv/study-log
sudo chmod 700 /srv/study-log
```

服务和维护容器使用 UID/GID 1000。工具只挂载指定的实例父目录。Web 读写实例内的 `data`、`backups` 和 `index`，启用 AI 设置时还会挂载 `config`。检索服务只读日志，需写入索引目录。若有权限错误，应修正这个专用目录的授权，不用 root 运行应用，不递归改动其他目录。

3. 核对配置并拉取镜像。以下命令应列出 Web、MCP 和 tools 三个镜像，版本均为 `0.5.0`。若已离线导入全部镜像，可跳过 `pull`。

```sh
docker compose config --quiet
docker compose --profile retrieval --profile tools config --images
docker compose --profile retrieval --profile tools pull
docker image inspect --format '{{.RepoTags}} {{.Os}}/{{.Architecture}}' $(docker compose --profile retrieval --profile tools config --images)
```

4. 初始化并启动：

```sh
docker compose run --pull never --rm --no-deps tools ops/instance.mjs init /instances/instance
docker compose up --pull never -d web
docker compose ps
```

示例中的 `/instances/instance` 映射到 `INSTANCE_PARENT` 下的 `instance`；自定义实例目录名时必须同步修改命令。初始化生成密码及会话密钥，只打印文件位置。用服务器上的私密编辑器查看 `INSTANCE_ROOT/.env` 中的 `APP_PASSWORD`，不要将配置发到对话或工单。已有有效实例直接挂载，不重新初始化或修改密码。

本机访问 `http://127.0.0.1:3560/study-log`（端口以 `WEB_PORT` 为准）。远程初次检查可从自己的电脑建立 SSH 转发：`ssh -L 3560:127.0.0.1:3560 user@server`，再访问同一地址。未配置模型也可保存日志、随记、收藏、搜索和查看统计。

## 可选模型和日志问答

聊天配置在实例 `.env` 中填写 `CHAT_API_URL`、`CHAT_MODEL`、`CHAT_API_KEY`；接口地址须按提供方填写完整地址。不用 AI 可保持空值。

### 允许从工作台设置 AI 服务

支持此功能的版本附带 `compose.ai-settings.yaml`。部署者可先使用这个覆盖文件启用实例私有配置，再决定是否允许通过工作台修改。先备份实例，按实际 `INSTANCE_ROOT` 创建 `config`，所有者为服务 UID/GID 1000，目录权限为 0700。首次启动会把实例环境中的模型设置导入私有文件，之后应用从该文件读取当前设置。实例 `.env` 中的模型值作为部署配置，更新后可重建容器，在“设置 → AI 服务”核对并恢复。

如需在 Web、Windows 远程模式和鸿蒙中修改，在**实例** `.env` 中填写以下三项。浏览器访问地址取协议、主机及实际端口。允许的模型接口逐项填写完整 HTTPS 地址，路径和查询一起参与匹配。把原有模型凭据保留在实例私有配置中。

```dotenv
AI_SETTINGS_REMOTE_WRITE_ENABLED=true
AI_SETTINGS_PUBLIC_ORIGIN=https://log.example.com
AI_SETTINGS_ALLOWED_ENDPOINTS='["https://api.deepseek.com/chat/completions"]'
```

```sh
docker compose -f compose.yaml -f compose.ai-settings.yaml config --quiet
docker compose -f compose.yaml -f compose.ai-settings.yaml up -d --force-recreate web
```

远程修改默认关闭。启用后，知道工作台访问密码的人可以修改这个实例共用的 AI 设置，每次操作均需重新确认密码。DeepSeek 预设支持读取模型，自定义服务可手动填写模型名称。尝试生成由用户发起，按服务商规则计费。远程修改的模型地址使用部署时允许的 HTTPS 目标及公网 DNS；已有部署的私有模型服务可继续由部署者维护。关闭远程修改时保留覆盖文件和允许列表，可继续使用已保存的远程配置。

日志问答还需要检索服务。生成独立随机 token，将同一个值分别存入实例文件（不写入部署目录 `.env`）：

- 实例 `.env.mcp`：`MCP_HTTP_TOKEN=<随机长token>`。
- 实例 `.env`：`STUDY_LOG_MCP_URL=http://study-log-mcp:3020/mcp`、`STUDY_LOG_MCP_TOKEN=<相同token>`。

两份凭据文件只授予实例维护者和运行所需账户访问，Linux 通常使用所有者 UID 1000、模式 0600。不要把 token 放入命令历史。可选向量／重排配置沿用源码文档；不配置时使用关键词检索。

```sh
docker compose --profile retrieval up -d --force-recreate
docker compose --profile retrieval ps
```

改变实例环境配置后需要重建容器；仅 `restart` 不会重新加载环境文件。检索不暴露宿主端口，不应单独公开 3020。

## HTTPS 和多设备访问

默认只绑定服务器的 `127.0.0.1`，不会自动修改防火墙、系统代理、其他容器或已有网站。公网／鸿蒙访问需自行接入 HTTPS 反向代理，并在实例 `.env` 设置 `COOKIE_SECURE=true`，随后重建 Web 容器。服务器本机的 Nginx 可在你已有、证书已配置的站点中参考：

```nginx
location /study-log {
    proxy_pass http://127.0.0.1:3560;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_buffering off;
    proxy_read_timeout 240s;
    client_max_body_size 201m; # 与应用最多 10 张、每张 20 MiB 的图片请求上限配套
}
```

将片段合并到现有站点配置，并沿用站点原有的证书和安全策略。代理运行在容器内时，按实际容器网络填写上游地址。

## 连接 Windows 和鸿蒙

浏览器使用完整地址 `https://你的域名/study-log`。Windows 在“文件 → 使用方式…”选择“连接工作台”。鸿蒙在首次连接页填写工作台地址和访问密码，稍后也可从“设置 → 学习记录”更换连接。地址通常填写 `https://你的域名`，客户端会使用 `/study-log` 路径。

三个入口连接同一实例时共用学习记录；Windows 的“本地使用”仍是另一份学习记录，切换不会上传或同步。`127.0.0.1` 在手机上表示手机本身，不能用服务器的回环地址连接。没有域名时可先通过 SSH 转发试用浏览器，不因此开放明文公网服务；局域网 HTTP 仅用于明确启用的测试连接。

## 日志搜索索引

Web 服务在实例的 `index/log-search/` 下保存可重建的 SQLite 索引。请为 Web 容器保留可写的 `index` 挂载，即使没有启用问答服务也需要它。索引包含日期、标题位置和字符组合信息，应按学习记录的权限保护。完整备份不包含索引。

升级或恢复完整备份后，启动 Web 服务即可自动预建索引。每次启动会核对现有索引，只解析缺失或有变化的文件，每批最多提交 8 个源文件。正常停止后，下次启动会接着处理。异常退出后如有实例锁，请按下文的故障处理步骤恢复。打开月份列表或搜索时，当前工作空间会优先排队，已开始的批次会继续运行。保存、删除和恢复历史版本后，工作台会更新对应的源文件索引。

集中开放访问前，用 `docker compose up -d --wait web` 等待首页可用、预建队列处理完毕。健康检查不会阻止直接访问端口，也不会因个别工作空间预建失败而阻塞其他用户。请在 Web 容器日志中核对 `Log index prebuild complete` 和失败数。如果出现 `Log index prebuild incomplete`，请检查索引目录写权限、磁盘空间和源文件格式。索引不可用时仍可直接搜索 Markdown 文件。自定义启动请用 `npm run build` 构建，并将 `LOG_ROOT` 和 `INDEX_ROOT` 设为绝对路径，索引目录应独立于日志和备份。

## 日志历史版本

日志历史版本默认开启、不限制保留期限。在实例 `.env` 中可设置 `LOG_HISTORY_ENABLED=false` 停止后续记录，或设置 `LOG_HISTORY_DAYS=30`；期限仅支持 `0`（不限）、`30`、`90`、`180`、`365`。修改后重建 Web 容器以加载配置。

关闭不会删除已有版本；设置期限后，仅在成功保存对应日志时清理其过期历史版本。随记事务恢复文件不受此开关影响。历史版本与原有学习记录在同一实例内，不代替下面的独立归档。

## 停止、备份和恢复

```sh
docker compose --profile retrieval stop
docker compose run --rm --no-deps tools ops/archive-cli.mjs backup /instances/instance /instances/backup-20261007.slarchive
docker compose run --rm --no-deps tools ops/archive-cli.mjs verify /instances/backup-20261007.slarchive
```

先停止所有写入。每次备份使用新文件名，归档须位于实例目录之外。归档包含学习记录、历史版本和连接配置，可能含密码和模型密钥，未加密。将归档和同名 `.sha256` 校验文件一起保存在其他磁盘的私有目录。派生索引不归档。命令失败时保留现场排查，不删除实例锁。

恢复到**尚不存在**的新目录，不覆盖旧实例：

```sh
docker compose run --rm --no-deps tools ops/archive-cli.mjs restore /instances/backup-20261007.slarchive /instances/restored
```

将部署 `.env` 的 `INSTANCE_ROOT` 改为 `/srv/study-log/restored`，保持使用与归档匹配的镜像版本，再启动。已有密码、学习记录和模板保持不变，外部服务地址需按目标环境核对。Windows 本地包使用相同归档格式；两边搬迁不会自动同步。

## 更新与故障处理

### 从 0.4.0 升级到带全文索引的版本

1. 保留旧版部署文件、部署用的 `.env`、镜像和原有的 Compose 项目名。在独立目录准备新版部署文件，按“首次使用”的第 1 步创建新版 `.env`，填入原实例路径和端口，再按第 3 步拉取并核对三个镜像。
2. 暂停外部访问和其他写入。用旧版执行上面的停止、备份和校验命令。先把备份还原到未使用的目录，核对资料可读，确认回退可行后再继续。检查结束后停止演练实例。
3. 使用目标版本的 Compose 文件，保留原实例路径、端口和已启用的服务。新版 Web 也需要挂载 `INSTANCE_ROOT/index`，先确认该目录存在且容器可写。仅修改旧部署文件中的镜像标签会漏掉这一挂载。
4. 执行 `docker compose config --quiet` 后，按上文启动服务并检查预建结果。使用原密码登录，核对旧日志、历史版本、附件、随记、收藏和搜索结果。确认能保存并重新读取一条测试记录后再恢复访问。启用了检索服务时一并检查检索结果。

### 失败时回退

暂停写入并正常停止新版。若新版已经保存了新内容，先用新版另做一份完整备份并校验，保留两份归档及各自的校验文件。**回退只恢复升级前的内容。** 新增记录需在独立目录用新版恢复并核对，两份资料不会自动合并。

使用原来的部署文件和旧版工具，把升级前归档恢复到尚不存在的目录。将旧版部署配置的 `INSTANCE_ROOT` 指向恢复目录，再用旧版镜像启动和复查。不要让旧版直接写入新版使用过的目录。

异常退出可能留下 `data/.instance-operation.lock`。先用 `docker compose --profile retrieval ps -a`、`docker compose logs --tail 100 web` 核对服务状态，保留原目录和日志。不要删除锁或强制启动另一个写入进程。若服务无法重新打开，按上述步骤从已校验的备份恢复，另行核对备份之后的改动。端口冲突时调整 `WEB_PORT`，目录错误时核对两个实例路径。对外提供日志前先检查敏感内容。

不使用 `down -v`、全局 prune 或批量清理其他项目来排查。本目录没有接管服务器的一键安装脚本。
