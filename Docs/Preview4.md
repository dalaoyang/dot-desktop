# Spaces Preview 4 · Codex 研发任务

基于 e52b9ab。沿用 Preview 3 的单窗口、官方 Dot 登录与附件、透明头像和原应用标识。真实工作空间使用本机官方 Codex CLI 的独立登录。Dot 的登录不会传给 CLI。请只选择可信项目，不要同时打开多个版本。v1.json 继续存储空间和线程，新增轮次与补丁记录。提示、命令、回复和补丁可能包含敏感项目内容，数据以明文保存在本机，升级前可备份。

## 在 Mac 上运行

Apple Silicon、macOS 26、Xcode 26.3。先按官方方式安装 Codex CLI，在终端用 `codex --version` 和 `codex login status` 检查。需要时自行执行 `codex login`。应用依次搜索 /opt/homebrew/bin、/usr/local/bin、~/.local/bin 和进程 PATH 中的绝对目录。Finder 的 PATH 可能与终端不同。

```sh
git clone --branch experiment/spaces-preview-4 --single-branch https://github.com/dalaoyang/dot-desktop.git dot-preview-4
cd dot-preview-4
swift test --jobs 2
swift Scripts/FocusTests.swift
Scripts/build.sh
```

从 dist 解压应用，或用 `swift run DotDesktop`。在 Spaces 新建空间并选择可信目录。输入任务后可在详情中查看计划、流式回复及时间线。Inbox 中的审批只允许一次或拒绝，审批前请完整检查命令、目录和补丁。在右栏追问或要求修改，最终核对结果后确认验收。拒绝单个动作不代表整轮会失败，断开连接也不保证外部操作已经停止。

## 真实验收入口

在本机图形登录会话的仓库根目录运行以下命令。此流程可能消耗模型额度。

```sh
Scripts/accept-spaces.sh
```

脚本建立临时 Git 项目并提交单文件基线。在单独的 XCTest 窗口中使用应用的 Workspace、WKWebView、本地资源、Swift 管道、CLI 搜索路径和真实 App Server。仅预置项目与任务草稿，使用单独的 session.json，不加载 Dot，不改日常工作台。项目所在目录会打印到终端，保留供人工检查。

1. 核对目录和草稿，手动点击「发起任务」。只测试 Greeting.txt 从 before 改成 after。
2. 等第一次写入请求出现，点击「拒绝」。确认文件未变并等待该轮结束。
3. 在同一任务的右栏发送「请按原要求重试，仅用 apply_patch 修改 Greeting.txt」。检查目录和完整补丁，仅在确实符合预期时允许一次。遇到无关命令、扩大权限或额外文件应拒绝并停止验收。
4. 检查真实回复和「本轮 · 查看变更」，核对磁盘文件，点击「确认验收」。测试检查同一线程、两轮记录、拒绝及允许、回复、Diff 内容和实际文件，最后打印 git diff。关闭窗口或超时会失败。模型行为可能不同，未触发相应审批、无 Diff 或缺失真实回复都不能视作完整通过。

## 事件和故障处理

- 依据官方 CLI 0.172.0-alpha.2 的 `codex app-server generate-ts` v2 类型。initialize 后执行 account/read，refreshToken 为 false。仅判断是否需要登录，不读凭据文件，不记录账号详情。会话建立前核对返回目录、readOnly、on-request 与 user。仅使用当前进程、线程与轮次的事件。已关联任务只做 thread/resume，恢复失败不会另建会话。
- 计划和回复增量只在内存中展示，最终回复来自 item/completed。turn/diff/updated 的最新快照覆盖旧值。若缺少汇总，只展示 status 为 completed 的 fileChange 项，标明来源。审批提案与被拒绝的改动不当作完成结果。不会通过扫描工作区猜测任务归属。服务端 Diff 可能不含命令写入，最终仍需核对磁盘。历史 Diff 和本轮分开显示。
- 无匹配轮次、缺少补丁、扩大根目录授权、网络和不支持的请求均不授权。审批中补丁发生变化则断开并提示重新核对。不支持自动审批。演示不启动进程。
- 本地启动与连接、CLI 缺失、项目目录不可用、登录失效、权限、HTTP 403、网络、模型、配额和上游异常分别使用固定提示，不展示原始错误体、网址或 stderr。403 只证明请求被拒绝，需核对账号与组织、模型范围和网络策略。用户主动提交的内容、实际命令和真实 Diff 按原文展示，不属于诊断脱敏范围。

## 回归记录

Chromium 与 Playwright 离线测试按 [Preview 3](Preview3.md) 的方式串行运行 Spaces.cjs、Inbox.cjs、Preview3.cjs，再运行 `node Tests/Preview4.cjs`，均通过。新增用例覆盖登录门槛、错误分类与脱敏、流式回复、审批变化、实际与拟议补丁区分、跨轮次和重启恢复。

macOS 的 swift test 包含独立合成进程 Tests/Fixtures/app-server.py，经实际 WKWebView 和 Swift 管道验证事件及续聊，不请求模型。真实窗口测试默认跳过。云端单独执行 `SPACES_LIVE=1 node Tests/SpacesLive.cjs` 确认握手、登录检查、只读策略、turn/started 和线程恢复，真实模型响应仍为 HTTP 403，正确进入阻塞，未验证模型回复、实际文件审批、真实 Diff 与最终验收。
