# 鸿蒙客户端

鸿蒙客户端连接学习日志工作台，可在手机、平板和鸿蒙 PC 上阅读、编辑和检索记录。日志、随记、收藏、问答和统计与网页共用服务器中的数据。

## 使用前准备

- 按[服务器部署指南](../deploy/README.md)启动工作台，准备可从目标设备访问的地址和访问密码。
- 安装 DevEco Studio 与 HarmonyOS SDK `6.1.1(24)`。
- 使用 DevEco 打开 `study-log-harmony`，为本机生成 `local.properties` 并设置 `sdk.dir`。
- 为目标设备配置自己的应用身份、证书、私钥和 Profile。

首次打开时，在首页填写工作台地址。客户端按服务类型显示访问密码或账号、密码。使用受邀服务时，先在浏览器中打开邀请链接创建账号，再在客户端登录。日志生成、重点标注、随记提取、分类建议和问答可选择获准模型并查看本月剩余额度。

切换账号后，客户端读取所选工作空间的资料。日志和随记草稿、待确认任务随原连接保留；有问答编辑时，切换前先确认处理方式。生成、标注、提取或分类遇到连接中断时，使用相同材料和模型重试可读取原操作的结果。

远程访问建议使用受信 HTTPS；局域网 HTTP 可在连接选项中显式开启。

## 公共界面库

`workbench_ui` 是工程内的 HAR 源码模块。入口模块通过 `@study-log/arkui` 引用窗口适配、主题资源、弹窗、快捷设置和基础控件。认证、网络、资料及各业务页保留在 `entry`。克隆后可直接用下方指令安装依赖，无需额外下载组件库。

变更共享文件时，更新 `workbench_ui/oh-package.json5` 版本，执行 `ohpm install` 刷新入口模块锁文件。在 `study-log-harmony` 执行以下命令，把对应版本与输出的 SHA-512 追加至 `scripts/arkui-integrity.json`，再运行测试。保留已有版本的摘要。检查范围包括源码、资源、模块配置和许可，也会统一文本换行。

```powershell
node --input-type=module -e "import { arkuiSources } from './scripts/arkui-sources.mjs'; console.log((await arkuiSources('workbench_ui')).integrity)"
```

## 依赖与测试

以下 PowerShell 命令从仓库根目录执行，将 DevEco Studio 路径替换为本机路径：

```powershell
$devEcoStudio = 'D:\Software\DevEco Studio'
npm --prefix study-log-web ci
Set-Location study-log-harmony
npm ci
npm --prefix editor-runtime ci
& (Join-Path $devEcoStudio 'tools\ohpm\bin\ohpm.bat') install
npm test
```

`npm test` 运行客户端协议与原生方法测试，以及编辑器运行时的逻辑回归。分屏滚动的浏览器检查可在 `editor-runtime` 中运行 `npm run test:browser:split-scroll`。

协议测试会复用相邻 Web 工程的时间和链接实现，因此需要先安装 Web 依赖。

## 构建与签名

未配置签名时，可以生成供检查的未签名 HAP：

```powershell
node (Join-Path $devEcoStudio 'tools\hvigor\bin\hvigorw.js') --mode module -p product=default -p module=entry@default -p buildMode=release assembleHap --no-daemon
```

输出位于 `entry\build\default\outputs\default\entry-default-unsigned.hap`。

真机安装需要在 DevEco 中配置与应用身份匹配的证书、私钥和 Profile。仓库默认包名为 `org.studylog.workbench.publicedition`；使用自己的应用身份时，将 `AppScope/app.json5` 中的 `app.bundleName` 调整为 Profile 对应的包名。签名材料保存在本机环境。

生成 `entry-default-signed.hap` 后，可通过 DevEco 或 HDC 安装。同一应用的后续更新使用相同包名和匹配签名，即可保留设备上的应用资料。

## 连接与设置

1. 在首页填写工作台地址和访问密码，选择“连接工作台”。
2. 连接后选择日期阅读记录，或新建当天日志并保存。
3. 在“设置 → 工作台连接”中更换或断开当前工作台。
4. 在“设置 → AI 服务”中查看模型能力；服务器开放远程修改时，也可以在客户端完成配置。

模型配置由服务器集中保存。生成内容会在客户端展示，确认后再写入学习记录。

## 编辑时引用日志

在日志源码或随记正文、个人理解中，选中文字后使用「内部链接」或按 Ctrl+Shift+K。选中的文字会用来查找目标，并在插入后显示为链接文字。可以修改搜索词、按日期筛选，或展开候选旁的箭头查看上下文。直接选择整篇日志或三级小节即可插入。未选中文字时可以自定义显示文字。无法区分的同名小节只能链接到整篇日志。

插入只修改草稿。按 Ctrl+Z 可撤销，随记也可点工具栏的撤销按钮。目标日志已变化时重新选择，插入位置已变化时请关闭选择器并重新选取。工作台服务须支持内部链接目标校验。

## 编辑器运行时

日志源码编辑器的维护入口位于 [`editor-runtime`](editor-runtime/README.md)。修改 `editor-runtime/src` 后运行构建脚本生成客户端使用的 `editor.js`，依赖许可见 `entry/src/main/resources/rawfile/editor/LICENSES.txt`。

## 离线阅读资源

阅读器使用随客户端打包的公式、图表和 HTML 清理脚本。更新这些依赖时，先在 `study-log-web` 安装锁定的依赖，再从仓库根目录运行 `node ops/harmony-reader-assets.mjs`。脚本复用阅读器已经加载的 KaTeX 和 DOMPurify。只需核对资源时，运行 `node ops/harmony-reader-assets.mjs --check`。
