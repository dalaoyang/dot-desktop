# Spaces Preview 3

本分支从 Preview 2 的 fe97f1c 出发，合入 v0.2.3 的 c6939b6。应用标识仍为 `com.github.dalaoyang.dot-desktop`，与正式版共用应用设置和 Dot 的持久化 WebKit 存储。请退出其他版本再运行。建议先备份 `~/Library/Application Support/com.github.dalaoyang.dot-desktop/Spaces/v1.json`。旧版本不理解新字段，回退时不要同时运行两个写入实例。

## 在 Mac 上构建

在 Apple Silicon、macOS 26 和 Xcode 26.3 环境，使用独立检出目录。以下命令按顺序执行。

```sh
git clone --branch experiment/spaces-preview-3 --single-branch https://github.com/dalaoyang/dot-desktop.git dot-preview-3
cd dot-preview-3
swift test --jobs 2
swift Scripts/FocusTests.swift
Scripts/build.sh
```

解压 `dist/Dot Desktop.app.zip`，保留原版。开发时也可执行 `swift run DotDesktop`。应用使用 ad hoc 签名，未经公证。

## 体验路径

1. 启动仍是 Dot。使用原官方网页登录和上传附件。顶部或 ⌘1、⌘2、⌘3 切换 Dot、Spaces、Inbox。⌘K 仅搜索本地工作空间、任务及记录。原 ⌃⌥D 全局唤起、⇧⌘S 专属模式、窗口置顶和透明 Dock 头像设置继续可用。
2. 打开 Spaces，选择 HERA 合成示例。任务按待处理、进行中、已知悉的阻塞和已验收分组。点击组名折叠，切换列表和看板。点任务打开时间线，拖动两侧分隔条调整宽度，窄窗使用抽屉。活动按任务最近更新时间排列。
3. 文档页可创建笔记或关联本地文档。引用会将笔记全文或文件路径写入可编辑的新任务草稿。文件内容不自动上传。草稿和任务记录以明文存入本机 v1.json，停止输入 250 毫秒后保存。不要写入密钥。
4. Dot 页的「转为任务」只接受手动输入或粘贴。核对文字、目标空间及目录后显式确认。取消不会发起任务。不会读取对话、剪贴板、登录凭据或私有记忆。切换面板时两个 WebView 保持挂载，只有本地工作台安装任务通信桥。
5. Inbox 角标按任务计数。仅显示审批、待验收和未处理的阻塞。按当前筛选连续处理，操作使任务离开队列时转到下一条。确认验收与模型执行结束分开。要求修改只预填可编辑的草稿。审批仅允许一次或拒绝，详情显示服务器请求。断开不能保证外部操作停止。
6. 新建真实工作空间要选择可信目录并安装、登录 Codex CLI。沿用 App Server 只读沙箱与人工按需审批。同一任务追问恢复原线程。合成示例不会启动 CLI。工作台不提供模型切换、任意附件上传或完整 Git 差异浏览器。Dot 网页的色彩也取决于网站自身设置。

## 验证

离线页面测试在 Chromium 与 Playwright 下通过。覆盖真实协议的合成事件、跨空间路由、过期审批、恢复、分组和看板、深浅色、拖动、文档引用、搜索、草稿、窄窗及手动转任务。可在仓库根目录启动本机静态服务，浏览器版仅用于合成测试，不含原生 Dot。

```sh
python3 -m http.server 8310 --bind 127.0.0.1 -d Sources/DotDesktop/Spaces
```

另一个终端依次执行以下命令，需 Node 可解析 playwright，使用系统 Chromium 时可额外设置 CHROMIUM 指向浏览器可执行文件。

```sh
export SPACES_URL=http://127.0.0.1:8310
node Tests/Spaces.cjs
node Tests/Inbox.cjs
node Tests/Preview3.cjs
```

Swift 测试包含本地 WKWebView 的审批、计数、验收和临时目录恢复。仍需 Mac 实测统一窗口的鼠标和键盘切换、登录保持、附件、头像跟随与真实任务。先前环境的模型请求返回 HTTP 403，未据此声称真实回复、审批或连续追问成功。
