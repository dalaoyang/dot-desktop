import SwiftUI
import UniformTypeIdentifiers

struct Preferences: View {
    @ObservedObject var controller: Controller
    @State private var error = ""

    var body: some View {
        Form {
            Section("外观") {
                TextField("窗口名称", text: $controller.name, prompt: Text("Dot Desktop"))
                HStack {
                    Image(nsImage: controller.icon ?? NSWorkspace.shared.icon(forFile: Bundle.main.bundlePath))
                        .resizable().scaledToFit().frame(width: 64, height: 64)
                    Button("选择图标…") {
                        let panel = NSOpenPanel()
                        panel.allowedContentTypes = [.png, .icns]
                        if panel.runModal() == .OK, let url = panel.url { save(url) }
                    }
                    Button("恢复默认") { save(nil) }.disabled(controller.icon == nil)
                }
                Text("图标在运行时显示于 Dock。更改 Dock 名称需重新打包。")
                    .font(.caption).foregroundStyle(.secondary)
                if !error.isEmpty { Text(error).foregroundStyle(.red) }
            }
            Section("窗口") {
                Toggle("专属对话模式", isOn: $controller.focused)
                Toggle("窗口置顶", isOn: $controller.pinned)
                Picker("全局显示或隐藏", selection: $controller.key) {
                    Text("关闭").tag("")
                    ForEach(Shortcut.codes.keys.sorted(), id: \.self) { key in
                        Text("⌃⌥" + key).tag(key)
                    }
                }
                if controller.conflict { Text("快捷键注册失败，请选择其他组合。").foregroundStyle(.red) }
            }
        }
        .formStyle(.grouped).frame(width: 430, height: 410)
    }

    private func save(_ url: URL?) {
        do {
            try controller.saveIcon(url)
            error = ""
        } catch let failure { error = failure.localizedDescription }
    }
}
