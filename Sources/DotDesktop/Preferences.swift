import SwiftUI

struct Preferences: View {
    @ObservedObject var controller: Controller

    var body: some View {
        Form {
            Section("外观") {
                TextField("窗口名称", text: $controller.name, prompt: Text("Dot Desktop"))
            }
            Section("Dock 图标") {
                HStack(spacing: 16) {
                    Image(nsImage: controller.icon ?? NSWorkspace.shared.icon(forFile: Bundle.main.bundlePath))
                        .resizable().scaledToFit().frame(width: 76, height: 76)
                    VStack(alignment: .leading, spacing: 8) {
                        Button("使用当前 Dot 头像…") { controller.useAvatar() }
                        HStack {
                            Button("从图片选择…") { controller.chooseIcon() }
                            Button("恢复默认") { controller.resetIcon() }.disabled(controller.icon == nil)
                        }
                    }
                }
                Text("确认后应用于运行中的 Dock 图标。切换 Dot 后可重新选择。")
                    .font(.caption).foregroundStyle(.secondary)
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
        .formStyle(.grouped).frame(width: 460, height: 480)
    }
}
