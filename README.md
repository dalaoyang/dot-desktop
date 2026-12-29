# Dot Desktop

[下载最新版](https://github.com/dalaoyang/dot-desktop/releases/latest) · 维护者 [@dalaoyang](https://github.com/dalaoyang)

在 Mac 上用独立窗口打开 [ChatGPT Dot](https://chatgpt.com/dots)。按 **⌃⌥D** 随时唤起对话，再按一次即可隐藏。默认开启专属对话模式，识别到 Dot 对话后收起 ChatGPT 全局导航。

Dot Desktop 是独立开发的非官方客户端，与 OpenAI 无隶属关系。应用使用 macOS 自带的 WebKit 加载官方网页，无需单独运行浏览器、配置 API 密钥或部署后端。对话历史、流式回复、语音、文件、任务和审批均由官方网页提供，实际可用性取决于账号权限和网页兼容性。

## 系统要求

- 配备 Apple Silicon 的 Mac，运行 macOS 26 或更高版本。安装包仅含 arm64 架构。
- 网络可访问 ChatGPT，并有可使用 Dot 的账号及工作区。应用不会开通 Dot 权限或自动创建助手。

## 安装与升级

**v0.2.2 使用 ad hoc 本机签名，未经 Apple 公证。** 首次打开时 macOS 可能阻止运行。请先核对来源和校验值，参考 [Apple 的安全说明](https://support.apple.com/zh-cn/102445) 决定是否打开，也可审核源码后自行构建。无需关闭系统安全机制。

1. 在 [GitHub Releases](https://github.com/dalaoyang/dot-desktop/releases/latest) 的 **Assets** 中，将以 `.app.zip` 结尾的应用压缩包和 `SHA256SUMS.txt` 下载到同一目录。也可以直接下载 v0.2.2 的 [Apple Silicon 安装包](https://github.com/dalaoyang/dot-desktop/releases/download/v0.2.2/Dot-Desktop-v0.2.2-arm64.app.zip) 和 [校验文件](https://github.com/dalaoyang/dot-desktop/releases/download/v0.2.2/SHA256SUMS.txt)。
2. 如果文件保存在「下载」目录，解压前在终端运行以下命令。确认输出显示对应压缩包名称和 `OK` 后再继续。

   ```bash
   cd "$HOME/Downloads"
   shasum -a 256 -c SHA256SUMS.txt
   ```

3. 解压，将 `Dot Desktop.app` 拖到「应用程序」。升级前请先保存未发送的草稿，按 **⌘Q** 完全退出旧版，再替换应用。只保留一个安装副本。
4. 启动后按官方页面提示登录，选择已有 Dot 所在的工作区。如果停留在 ChatGPT 首页，按 **⌘0** 返回 Dot。

升级沿用应用标识 `com.github.dalaoyang.dot-desktop` 和 WebKit 默认持久化数据存储。替换应用通常会保留设置和登录状态，服务端仍可能要求重新验证。

## 日常使用

新窗口初始内容尺寸为 520 × 760，最小为 360 × 480，支持缩放、全屏和位置记忆。可在「文件 → 窗口置顶」或设置中切换置顶。关闭窗口后应用留在后台，点击 Dock 图标即可再次打开。

| 快捷键 | 功能 |
| --- | --- |
| ⌃⌥D | 全局唤起或隐藏对话窗口 |
| ⇧⌘S | 切换专属对话模式与完整网页 |
| ⌘1 | 显示对话窗口 |
| ⌘0 | 打开 Dot 入口 |
| ⌘R | 重新加载当前页面 |
| ⌘, | 打开设置 |
| ⌘W / ⌘Q | 关闭窗口 / 退出应用 |

如果全局快捷键冲突，可在「设置 → 窗口」改用 ⌃⌥K、⌃⌥J、⌃⌥Space，或关闭全局快捷键。

### 专属对话模式

在「显示 → 专属对话模式」或「设置 → 窗口」切换。要访问项目、历史列表或账号入口，按 **⇧⌘S** 恢复完整网页。切换时沿用当前网页，不主动刷新或清空草稿。窗口宽度改变后，文字换行和图片加载可能使滚动位置略有变化。

启动、返回 Dot 或重新加载时，应用会显示带图标的原生加载画面，等待对话输入框可见、侧栏隐藏并且布局连续三帧稳定。识别到登录、验证、错误或交互提示时会放行。可点击「显示网页」跳过本次等待，专属模式仍保持开启。

网页结构变化、网络过慢或脚本失效时，应用最多等待 **12 秒** 就会显示当前网页。超时、手动跳过或识别失败时仍可能短暂看到导航，部分页面会保留完整布局。

### 窗口名称和 Dock 图标

在「设置 → 外观」修改窗口标题，留空恢复默认名称。窗口标题与 Dock 中的应用名称分别设置。

在「显示 → Dock 图标」或「设置 → Dock 图标」中选择图标，核对预览后确认。

- **使用当前 Dot 头像** 仅在你点选时尝试读取对话顶部的头像。跨域限制、动态头像或多个候选图片都可能导致读取失败。
- **从图片选择** 支持 PNG、JPEG、HEIC、WebP 和 ICNS。切换到其他 Dot 后可重新选择，图标不会自动跟随切换。
- **恢复默认** 删除本机保存的自定义图标副本。

自定义图标用于运行中的 Dock，重启后会重新应用。Finder 和退出后固定在 Dock 的图标可能仍显示默认图标。

## 隐私与兼容性

- 登录与对话由官方网页处理。应用不会提取 Cookie 或令牌、收集聊天正文、自动发送消息或代为审批。网页本身仍会按服务提供方的规则处理数据。
- 布局脚本在 WebKit 隔离环境中检查页面结构。头像功能不截取整个窗口，也不另行请求图片地址。确认使用的图标保存在本机 Application Support，偏好保存在 UserDefaults。
- 应用与默认浏览器的登录会话相互独立。部分企业 SSO、外部附件或第三方验证可能转到浏览器。上传和下载使用系统文件选择窗口，保存时请选择新文件名。应用未启用 App Sandbox。

## 常见问题

| 现象 | 处理方法 |
| --- | --- |
| 左栏仍可见，或 Dot 菜单、输入框异常 | 按 ⇧⌘S 切换到完整网页。重新开启后用「显示 → 检查专属模式…」查看识别结果。 |
| 加载画面停留过久 | 点「显示网页」检查是否需要登录或确认操作。网络恢复后点「重试」或按 ⌘R。 |
| 登录循环、验证或 SSO 无法完成 | 在「文件 → 在默认浏览器打开 Dot」中使用受支持的浏览器。浏览器登录不会同步回应用。 |
| 没有找到已有对话 | 检查账号和工作区，再按 ⌘0。必要时切换到完整网页查看历史。 |
| 无法读取头像 | 等对话加载完成后重试，或使用本地图片。 |

[反馈问题](https://github.com/dalaoyang/dot-desktop/issues) 时请提供应用与系统版本、复现步骤、窗口尺寸和脱敏诊断结果。请勿附上真实对话、账号信息、完整网址、页面源码、凭证或网络日志。

## 从源码构建与验证

使用 macOS 26 和 Xcode 26.3。安装路径不同时，请调整 `DEVELOPER_DIR`。项目使用 SwiftUI、AppKit、WKWebView 和 Swift Package Manager，无第三方包依赖。

```bash
git clone --branch v0.2.2 --depth 1 https://github.com/dalaoyang/dot-desktop.git
cd dot-desktop
export DEVELOPER_DIR=/Applications/Xcode_26.3.app/Contents/Developer
swift test --jobs 2
swift Scripts/FocusTests.swift
Scripts/build.sh
shasum -a 256 "dist/Dot Desktop.app.zip"
```

构建脚本生成 arm64 Release 包，检查架构和签名，解压后再次验证签名、架构及布局脚本与样式资源。要更改应用包和 Dock 名称，可在构建时使用 `DOT_NAME="My Dot" Scripts/build.sh`。自定义名称仍沿用相同的应用标识。

[macOS 工作流](.github/workflows/mac.yml) 在 Apple Silicon 上还会启动解压后的应用，检查进程在六秒后仍然运行。若原生运行器排队，可手动运行工作流并选中 `cross_build`，使用 Intel Mac 交叉编译 arm64 包，此时跳过启动检查。不同构建的压缩包校验值可能不同。

Swift 单元测试和离线 WKWebView 测试不需要真实账号。实机验收时还需检查冷启动与重载、登录与会话恢复、草稿与历史滚动、附件、语音、审批交互和头像选择。
