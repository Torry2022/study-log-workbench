## 新增

- 受邀用户可在网页查看工作台介绍并创建账号。首次登录后可以查看示例和使用引导，也可跳过引导直接开始记录。
- Windows 和鸿蒙可登录已注册的账号。日志、随记、附件、历史版本和问答分别保存在各自的工作空间。
- 托管工作台可在问答、日志生成、重点标注、随记提取和分类建议中选择已分配的模型。可在 AI 服务设置中查看本月额度和可用模型。
- 网页、Windows 和鸿蒙支持导出诊断日志，便于排查登录、搜索跳转和后台恢复问题。导出包含运行事件和请求状态等技术信息。

## 改进

- 上次异常退出时遗留的编辑会暂存在本机。重新进入原日志或随记的编辑页时可继续修改，新随记的草稿可在随记列表中打开。
- 调整各端设置的入口与返回行为。网页和 Windows 的设置弹窗为工作台留出更多空间，鸿蒙连接表单为键盘和系统栏留出空间。
- 托管工作台的日志生成、重点标注、随记提取和分类建议在连接中断后，可用相同材料与模型重试并查看原操作结果。

## 修复

- 修复部分操作提示出现时使页面内容突然跳动的问题。
- 修复窄窗口中日期选择器和日志工具栏的布局问题。日期选择器保留在侧栏内，标题栏按钮文字按可用宽度逐步收起。

## 下载与安装

| 平台 | 下载 |
| --- | --- |
| Windows x64 | [安装包](https://github.com/Torry2022/study-log-workbench/releases/download/v0.4.0/study-log-desktop-0.4.0-x64-setup.exe)，安装包未签名 |
| 服务器（Docker） | [部署包](https://github.com/Torry2022/study-log-workbench/releases/download/v0.4.0/study-log-server-0.4.0.zip)，配套 Linux amd64 Web、MCP 和 tools 镜像 |
| 鸿蒙 | [未签名 HAP](https://github.com/Torry2022/study-log-workbench/releases/download/v0.4.0/study-log-harmony-0.4.0-unsigned.hap)，使用自己的应用身份、证书和 Profile 签名 |

文件校验：[SHA256SUMS.txt](https://github.com/Torry2022/study-log-workbench/releases/download/v0.4.0/SHA256SUMS.txt)。使用说明：[Windows](https://github.com/Torry2022/study-log-workbench/blob/v0.4.0/ops/desktop/README.md)、[服务器](https://github.com/Torry2022/study-log-workbench/blob/v0.4.0/deploy/README.md)、[鸿蒙](https://github.com/Torry2022/study-log-workbench/blob/v0.4.0/study-log-harmony/README.md)。

## 升级说明

- Windows 更新前请正常保存并退出。服务器更新前请停止服务并创建完整备份，再更换同版部署文件和镜像。需要回退时，请使用升级前的完整备份。
- 本机记录、自行部署和受邀账号使用各自的资料。受邀账号由浏览器中的邀请链接创建，注册后可在客户端连接。

**完整更新**：[v0.3.0 → v0.4.0](https://github.com/Torry2022/study-log-workbench/compare/v0.3.0...v0.4.0)。
