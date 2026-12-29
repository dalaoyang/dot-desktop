# Spaces Preview 5

基于 Preview 4 的 69a269c。分支为 `experiment/spaces-preview-5`。沿用原应用标识、头像、Dot 登录与工作台 v1.json。不要并行启动两个版本。任务、回复、命令、补丁与草稿在本机明文保存，升级前建议退出应用并备份工作台数据。

## 运行

Apple Silicon、macOS 26、Xcode 26.3。检出本分支，在仓库根目录依次运行以下命令。

```sh
swift test --jobs 2
swift Scripts/FocusTests.swift
Scripts/build.sh
```

解压 dist 中的应用包，或执行 `swift run DotDesktop`。真实项目需独立安装官方 Codex CLI 并登录，详见[安装和交互验收流程](Preview4.md)。仅选择可信目录。仍由 App Server 执行，默认只读、禁用沙箱网络、按请求交给用户审批。不会读取 Dot 会话或共享凭证。

## 从任务到验收

- 新任务用首个非空行首句作为标题，去掉常见前缀，最多取 32 个字素。展开「查看原始要求」核对全文。旧版自动标题仅在显示时缩短，存储中的标题与线程不改写。
- Inbox 默认只显示真实任务。示例空间单独分组，可以在「示例队列」处理模拟任务。示例不进入最近任务、真实筛选器和角标。重启或重新进入 Inbox 时返回真实队列。
- 详情顶部显示状态和当前决定。审批先核对目录、完整命令或补丁，逐项拒绝或允许一次。处理后保留当前任务，可主动点「下一条」。审批只在当前连接有效，断开后核对实际文件。
- 关键进展保留要求、答复、决定和异常，命令及审批原文默认折叠。回复支持标题、列表、粗体、行内代码、围栏代码和简单表格。仅创建固定 DOM 节点，外部链接、图片和 HTML 按文本显示。高亮为基础词法规则，大段代码退回纯文本。
- 代码变更分为待批提案、本轮和历史。允许一次不会自动产生变更。优先采用 turn/diff/updated 的最新快照，缺失时显示已完成的文件变更事件。没有服务端证据不代表磁盘未改动。点击关键进展下方的变更入口可放大核对。
- 验收报告只使用本轮 item/completed 的 commandExecution。可选 commands 数组引用原日志位置并记录状态及退出码，不额外存储 stdout、stderr。部分工具名按文本提示，需展开核对命令。失败、缺少退出码、无记录和旧数据都不能证明测试通过。续聊开始即解除旧证据关联。只有用户点「确认验收」才记为 accepted，执行结束或模型自述不会自动验收。

## 离线回归

需要 Node、Playwright 和 Chromium。启动静态服务器后在另一个终端串行运行。

```sh
python3 -m http.server 8510 --bind 127.0.0.1 -d Sources/DotDesktop/Spaces
```

```sh
export SPACES_URL=http://127.0.0.1:8510
for suite in Spaces Inbox Preview3 Preview4 Preview5; do
  node "Tests/$suite.cjs" || exit 1
done
```

可用 CHROMIUM 指定浏览器路径。Preview5.cjs 用离线消息验证新旧标题、示例隔离、审批停留、下一条、补丁归属、代码和表格、文本安全、重复事件、失败命令、验收持久化和续聊证据隔离。macOS 的 swift test 另覆盖 WKWebView 重载及离线管道。

## 仍需实机核对

Preview 4 在本机已报告真实任务、续聊、审批和 Diff 可用。Preview 5 需重新核对这些路径，另检查原登录、头像和已有空间，执行 Scripts/accept-spaces.sh 后将实际文件与变更页逐项对照。用一个真实测试命令核对验收报告的命令、退出码和未验证项。离线用例与交叉构建不代表真实服务或 Apple Silicon 启动验收。
