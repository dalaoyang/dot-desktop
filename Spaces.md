# Spaces 实验版

> 此文记录早期实验。当前单窗口操作与构建请看 [Preview 3](Docs/Preview3.md)。

[AI Inbox 跨空间待处理与验收说明](Docs/Inbox.md)

分支 `experiment/spaces`。默认仍启动 Dot。选择「文件 → 工作空间…」或按 ⌘2，按 ⌘1 返回聊天。关闭工作台窗口保留后台连接，退出应用会终止本应用启动的 App Server 进程。断开连接不能保证外部操作已停止。

![HERA 合成示例，摄于 Chromium，并非 macOS 实机](Docs/Spaces.png)

## 运行与体验

- Apple Silicon、macOS 26、Xcode 26.3 环境下，仓库根目录运行 `swift run DotDesktop`。如需打包，退出开发实例后串行运行 `swift test --jobs 2`、`swift Scripts/FocusTests.swift`、`Scripts/build.sh`。安装包在 `dist/Dot Desktop.app.zip`。
- 无需账号即可打开「体验 HERA 示例」。选择等待审核的任务，允许一次或拒绝，再继续讨论。示例内容均为合成数据，发起任务只会产生模拟审批。
- 真实任务需独立安装 [Codex CLI](https://developers.openai.com/codex/cli/) 并在终端完成 `codex login`。应用从 /opt/homebrew/bin、/usr/local/bin 和进程 PATH 搜索 codex。新建空间，输入「帮我创建一个 HERA 研发工作台，展示正在进行、等待审核、已完成和阻塞的任务」，检查名称和组件，选择可信项目目录。先尝试「只读概括 README 的运行步骤」。文档入口只打开文件，不自动将其内容发给模型。
- 其他平台可在仓库根目录运行 `python3 -m http.server 8173 --bind 127.0.0.1 -d Sources/DotDesktop/Spaces`，访问 [本机预览](http://127.0.0.1:8173/)。浏览器只提供合成模式，数据在该来源的 localStorage，和 Mac 应用分开。
- 回退前退出实验应用，切回原分支 `git switch work` 并重建。原版忽略 Spaces 数据。删除空间只删除本地关联，不删除项目文件或 Codex 自己的历史。

## 产品与实现

按目标切换空间，按任务进入讨论。侧栏汇总各空间待审数，底部输入框始终属于当前空间，切换时保留未发草稿至本次退出。一个任务关联一条线程，追问复用线程，多个任务可独立等待审批。会话入口和任务卡指向同一份记录。四列状态固定，由事件驱动，不允许拖动改变执行结果。「等待审核」专指执行授权，「已完成」仅代表本轮正常结束，不代表代码通过验收。

| 层 | 职责 |
| --- | --- |
| Desktop.swift | 保留 SwiftUI 菜单和原 AppKit 聊天窗口。按需创建独立 NSWindow |
| SpacesWindow.swift | 本地 WKWebView、原生目录和文件选择、原子存储、Process 与 stdio 管道 |
| Spaces/core.js | 描述解析、v1 校验、恢复策略、App Server 请求与事件处理 |
| Spaces/app.js | 受控组件、选择与草稿、任务详情、审批、跨空间事件分发 |

声明式配置示例（省略任务内容）如下。

```json
{"version":1,"selected":"a","spaces":[{"id":"a","name":"HERA 研发","demo":false,"cwd":"/Projects/HERA","parts":["board","list","stats","docs","sessions"],"docs":[],"tasks":[]}]}
```

本地关键词规则识别中文名称和组件，研发默认附加看板、统计、文档和会话。用户可在创建与管理时修正，至少保留看板或列表。无自由布局、模型生成脚本或远程组件。只加载打包资源，限制主框架导航，CSP 禁用外部连接和内联脚本，内容通过 textContent 和 WebKit 参数传递。使用独立非持久 WebKit 存储，不接触 Dot 页面、Cookie、记忆或登录凭证。

Mac 数据保存在 `~/Library/Application Support/com.github.dalaoyang.dot-desktop/Spaces/v1.json`。任务包含本地 ID、标题、状态、记录与可选 thread。所有空间共用一份原子写入的明文快照，目录、会话、文档路径与任务按空间分组。不是操作系统权限隔离，Codex 仍使用本机配置，同目录任务可能互相影响。避免输入敏感信息。只支持单应用实例，长记录会增加读写开销。重启时未完成任务变为阻塞，丢弃过期审批，不自动重发。续聊会恢复线程，但不补拉离线历史。

## 执行边界

每轮启动一个 `codex app-server`，按行交换 JSON。initialize → initialized → thread/start 或 thread/resume → 核对 readOnly、on-request、user → turn/start。按本地任务、线程与轮次匹配事件。turn/started 后显示进行中，item 事件记录命令、文件路径和完整回复，error 显示重试原因。只有 turn/completed 且 status 为 completed 才标完成。失败、意外断开或手动断开均归到阻塞。

支持 commandExecution 和具有变更明细的 fileChange 审批，按请求 ID 只回 accept 或 decline。没有可展示的请求、网络授权、会话级目录授权和未知请求返回错误。只读是执行沙箱的初始策略，允许命令提权可能访问项目之外的内容。CLI 的模型调用仍需网络。没有实现账号管理、实时 token 展示、自动调度或跨进程后台保活。

## 资料与验证记录

核对了 [OpenAI 官方 App Server 仓库说明](https://github.com/openai/codex/blob/main/codex-rs/app-server/README.md) 和本机 `codex-cli 0.172.0-alpha.2` 的 `codex app-server --help`、`codex app-server generate-ts --out /tmp/proto`，以生成的 v2 类型及实际事件为准。[开发者文档网页](https://developers.openai.com/codex/app-server/)、[Meta Newsroom](https://about.fb.com/news/) 和 [Meta AI](https://ai.meta.com/blog/) 在当前网络返回 403。Muse Spaces 的产品参考仅来自需求描述，未能从 Meta 官方资料独立确认。

在 Debian Linux 顺序执行，未向远端推送。

| 检查 | 结果 |
| --- | --- |
| Node 24 + Playwright + Chromium 合成交互 | 通过。示例、创建与重命名、删除、列表切换、模拟审批和续聊、重载、文本安全、并行任务、错线程事件、恢复、权限策略、文件拒绝和非法组件。原生桥使用测试替身 |
| 官方 CLI 实际运行 | 握手、创建线程、返回只读与人工审核策略、turn/start、turn/started、userMessage 通过。模型响应流多次 HTTP 403，最终 turn/completed failed，工作台逻辑归为阻塞。另起进程 thread/resume 成功，未发第二轮 |
| bash -n Scripts/build.sh 与 git diff --check | 通过 |
| 尚未验证 | Linux 缺少 Swift、AppKit 与 WebKit。未编译、签名或验证 macOS 启动、快捷键、原生桥、文件选择、磁盘恢复及 Dot 回归。真实模型成功回复、连续追问、命令与文件审批仍需可访问服务的环境 |

合成测试需 Node 可解析 playwright，先按上文启动本地预览，再执行下列命令。使用 Playwright 自带浏览器时省略 CHROMIUM。第二条会使用 CLI 自身账号，在临时目录发送无工具的短提示，可能消耗额度。它复用工作台协议实现，以 Node 管道替代 Swift 传输，模型失败时即使线程可恢复仍以非零退出。

```sh
SPACES_URL=http://127.0.0.1:8173 CHROMIUM=/usr/bin/chromium node Tests/Spaces.cjs
SPACES_LIVE=1 node Tests/SpacesLive.cjs
```
