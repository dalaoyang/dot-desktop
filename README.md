# Dot Desktop

面向 macOS 26 和 Apple Silicon 的独立 ChatGPT Dot 网页容器，非 OpenAI 官方客户端。启动时打开 [ChatGPT Dot](https://chatgpt.com/dots)。聊天、历史、流式回复、任务与审批由官方页面提供。应用没有创建 Agent 的逻辑，无需模型密钥、后端或 Chrome 进程。

**0.2.2 的加载过渡与头像识别仍待本机验证。** 如果官方或身份提供商拒绝嵌入式浏览器、出现验证循环或企业 SSO 无法返回，请在「文件」菜单选择「在默认浏览器打开 Dot」，在受支持的浏览器中访问官方页面。浏览器登录不会回传至应用。此时独立容器的登录验收仍未通过。请勿复制 Cookie 或绕过验证。

## 安装和首次运行

1. 从 [Actions](https://github.com/dalaoyang/dot-desktop/actions/workflows/mac.yml) 选择目标提交的成功构建，在 Artifacts 下载 `Dot Desktop.app.zip`。GitHub 可能要求登录，过期后可手动重跑工作流。
2. 解压，退出旧版本，复制应用至「应用程序」并启动。此开发版使用 ad hoc 签名，未公证。若 Gatekeeper 拦截，建议审核源码并本地构建，或按 [Apple 的说明](https://support.apple.com/zh-cn/102445) 判断是否信任来源。无需关闭系统安全机制。
3. 确认登录域名，按官方页面提示使用与已有 Dot 相同的账户和工作区。若登录后落在首页，按 ⌘0 回到 Dot。先核对已有历史，避免误建新助手。会话过期时按页面提示重新认证。
4. ⌘1 唤起窗口，⌘R 重载，⌘, 打开设置。⌘W 关闭窗口后进程保留，点击 Dock 图标再次显示。⌘M 最小化，⌘H 隐藏，⌘Q 退出。默认全局快捷键 ⌃⌥D，可换为 ⌃⌥K、⌃⌥J、⌃⌥Space 或关闭。使用系统热键注册，无需键盘监听。若注册失败请换一组。

## 专属对话模式

默认开启。在「显示 → 专属对话模式」按 ⇧⌘S，或到「设置 → 窗口」切换。关闭即恢复完整网页，可查找历史、项目或账号入口。选项保存在 UserDefaults。切换只改变当前页面的样式，不刷新、不重建 WebView。新窗口初始内容尺寸 520 × 760，最小 360 × 480，沿用 DotChat 窗口记忆。Bundle ID 仍为 `com.github.dalaoyang.dot-desktop`，升级前退出旧实例。

专属模式启动、返回 Dot 和重新加载时，应用用原生背景和应用图标覆盖网页。进入实际复合对话路径后，只有检测到可见输入框、已隐藏的导航和连续三帧稳定的布局，才正常揭开。入口跳转、网页加载完成和单独出现输入框都不会提前揭开。

登录、验证、错误和已识别的交互提示会放行。可随时点「显示网页」跳过本次遮罩，或按 ⇧⌘S 关闭专属模式。慢网络、脚本失效或未知结构下，最多等待 12 秒后显示原页面，适配脚本仍可继续工作。超时或手动跳过时可能看到侧栏。重复渲染不会重新盖住对话。

只有主窗口的官方 HTTPS 站点会启用适配。脚本在隔离环境中识别布局，通过 CSS 隐藏已识别的导航，保留官方输入、对话和功能菜单。没有匹配时会看到完整网页或未识别的入口。遇到缺失控件或验证异常，先按 ⇧⌘S 关闭。网页更新、窄屏布局和账号差异都可能影响识别，消息换行和异步加载也可能影响滚动锚点。

### 本机排查与验收

选择「显示 → 检查专属模式…」。只显示路由类别、结构是否匹配及适配状态，不显示实际网址、标识符、账号、正文或凭证。反馈时仅提供这些分类、窗口大小及哪些入口仍可见。不要发送真实页面截图、HTML、完整路径、控制台或网络日志。

以下是 `Sources/DotDesktop/Focus/DotFocusMode.js` 使用的**待实机确认**规则。用已登录账号分别检查入口、已有对话、刷新和前进后退。

- 已在本机观察到 `/dots` 经 `/dots/home` 进入 `/dots/<UUID>~<32位十六进制>`。复合路径使用独立规则，不要求 main 或 testid。检查诊断中的可见编辑器、同级导航链接、保护规则和唯一侧栏。只有可编辑区前面的独立分支同时含 /space、/plugins 和多个按钮，并通过对话与审批保护检查，才折叠该分支。导航和编辑器的 DOM 结构仍需实机复验。主窗口会先于网页处理 ⇧⌘S。
- 支持 `/dots`。候选 `/dots/<id>`、`/dots/c/<id>` 和 `/c/<id>` 还要求主区域或页头有 Dot 标识，即 data-testid 为 dot-header、dots-header、dot-conversation 或 dot-menu。普通对话不能只凭 /c/ 路径开启。
- 核对 `main` 或 `[role=main]` 内的 `#prompt-textarea` 或 composer-text-input，以及独立左栏的 `#stage-slideover-sidebar`、`#stage-sidebar-tiny-bar`、sidebar 或 left-sidebar。核对页头 open-sidebar-button、close-sidebar-button、chatgpt-logo 等控件是否与 Dot 菜单分离。未知路由或布局需更新规则及离线测试。
- 分别在 360、520 和宽屏下检查侧栏占位、Dot 头像与菜单、设置、语音、附件和发送按钮。在历史中间保留一份未发送草稿，反复切换检查位置、选择复制及右侧面板，重启检查模式记忆。还需核对流式消息、图片、Markdown、工具和审批、登录验证、异常提示及下方 MVP 清单。

## 个性化

设置里的名称修改窗口标题，留空恢复 Dot Desktop。默认图标源文件见 [Dot.svg](Resources/Dot.svg)，打包脚本使用对应的 1024 像素 PNG。

在「显示 → Dock 图标」或「设置 → Dock 图标」中操作。

- **使用当前 Dot 头像**。等对话加载后点击，核对预览再确认。只在手动请求时尝试读取官方复合对话路径顶部唯一匹配的图片或画布，不截屏、不请求图片地址。跨域限制、动态头像、多个候选或无法识别时，请使用本地图片。
- **从图片选择**。支持 PNG、JPEG、HEIC、WebP 和 ICNS。确认后将图标保存到本机，切换 Dot 后可重新选择，不自动跟踪账号或 Dot 身份。
- **恢复默认**。删除保存的图标副本。自定义图标用于运行中的 Dock，重启后会重新应用。Finder 和退出后的固定图标仍可能显示默认图标。

Dock 名称由 macOS 结合应用包名称和元数据决定。要使用自己的名称，运行 `DOT_NAME="My Dot" Scripts/build.sh`。脚本会在签名前设置包名、CFBundleName 和 CFBundleDisplayName。退出旧实例，安装新包并重新启动，必要时移除旧的 Dock 固定项再固定新版。保留同一 Bundle ID，请只安装一个版本。窗口标题可在设置中单独指定。运行时不修改已签名的包。

## 开发和验证

直接用 Xcode 26.3 打开 Package.swift 即可生成 SwiftPM 方案。无第三方包。为验证完整菜单、图标和会话，使用脚本打包后运行。

```bash
export DEVELOPER_DIR=/Applications/Xcode_26.3.app/Contents/Developer
swift test --jobs 2
swift Scripts/FocusTests.swift
Scripts/build.sh
ditto -x -k "dist/Dot Desktop.app.zip" dist/local
open "dist/local/Dot Desktop.app"
```

若 Xcode 安装路径不同，按实际路径调整。脚本会打印新生成的应用路径，也可以直接打开它。正式外部分发另需 Developer ID 签名、Hardened Runtime、公证和装订。本项目不申请证书或修改开发者账户。

- `Sources/DotDesktop` 用 SwiftUI 提供设置与状态界面，AppKit 管理单窗口、位置保存和热键。WKWebView 使用本应用默认持久化网站数据存储，登录能否跨重启取决于服务端策略与 Cookie 有效期。不会导入浏览器数据。关闭窗口会保留当前网页，退出后重新打开固定入口。
- `Browser.swift` 保留 WebKit 的 TLS 与认证处理，提供弹窗、文件选择、下载另存及网页对话框。已有文件不会被覆盖。网页内的错误和审批由网站显示，主页面导航失败可重试。断网期间已有页面的消息重连由网站负责。
- `Sources/DotCore` 定义名称规则和顶层导航策略。官方域名及部分身份提供商在应用内打开，其他 HTTP(S) 链接交给默认浏览器，自动跳转会要求确认。未列出的企业登录或外部附件地址可能转到浏览器。自定义协议默认阻止。
- 偏好保存在 UserDefaults，图标保存在用户 Application Support 下。此版本未启用 App Sandbox。除用户主动确认保存的图标外，项目不记录网页内容、授权令牌或附件，不向 CI 传递个人资料。勿提交本机网站数据、截图或真实对话日志。

Codex Cloud 在 Linux 上可用 Swift 6.2 执行 `swift test --jobs 2` 和 `swiftc -parse Sources/DotDesktop/*.swift`。前者仅测试可移植逻辑，后者仅检查语法。推送后在 macos-26 上依次运行 Swift 测试、临时 WKWebView 离线模拟 DOM 测试（不访问真实网站）、arm64 Release 打包、签名与归档检查和启动检查。启动检查仅在干净的 CI 机器运行，解压后启动进程并检查六秒后仍存活，不输入账户信息。工作流摘要记录提交和结果。仅构建与检查成功后上传压缩包。

## 分阶段验收记录

第一阶段 [40e3458](https://github.com/dalaoyang/dot-desktop/actions/runs/52474852592) 已通过 macOS 编译、arm64 架构检查和签名验证并上传最小应用。第二阶段增加原生交互与测试。各版本以对应 Actions 运行记录为准。CI 成功无法证明账号或服务可用。

以下项目均需在目标 Mac 上手工执行。验证时只记录结果，不附个人数据。

| 阶段 | 操作及预期 | 状态 |
| --- | --- | --- |
| 1 | 退出 Chrome、Safari、Codex，启动应用并确认显示官方 Dot 页面。重新打开并退出这些应用，对话窗口仍可用 | NOT_RUN |
| 1 | 用原账号走完官方登录和多因素验证，确认已有 Dot 及历史可见 | NOT_RUN |
| 2 | 发送无敏感信息的消息，观察流式回复、长对话滚动、历史和任务状态，核对审批可拒绝或确认且不会自动执行 | NOT_RUN |
| 2 | 上传临时文件、下载到新路径、取消另存，验证外链打开默认浏览器且对话仍在 | NOT_RUN |
| 2 | 断网重载后恢复网络并重试，验证登录失效时可重新认证 | NOT_RUN |
| 2 | 切换明暗、全屏、缩放、置顶、最小化、隐藏、关窗和 Dock 唤起。移动窗口并 ⌘Q 重启，核对位置、大小、设置和会话 | NOT_RUN |
| 2 | 修改名称、导入 PNG 和 ICNS、恢复图标、检查重新打包后的 Dock 名称，测试热键切换、冲突、禁用及重启保留 | NOT_RUN |

如 GitHub 的 macos-26 运行器容量不足，可在 Run workflow 勾选 cross_build，使用 macos-26-intel 和同版本 Xcode 运行原生单元测试并交叉编译 arm64 包。此时跳过启动检查，摘要显示构建主机为 X64。默认推送仍在 macos-26 验证。
