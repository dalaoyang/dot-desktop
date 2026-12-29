import SwiftUI

struct Preferences: View {
    @ObservedObject var controller: Controller

    var body: some View {
        Form {
            Section("外观") {
                TextField("窗口名称", text: $controller.name, prompt: Text("Dot Desktop"))
            }
            Section("Dock 图标") {
                Toggle("跟随 Dot 头像", isOn: $controller.followsAvatar)
                HStack(spacing: 16) {
                    Image(nsImage: controller.icon ?? NSWorkspace.shared.icon(forFile: Bundle.main.bundlePath))
                        .resizable().scaledToFit().frame(width: 76, height: 76)
                    VStack(alignment: .leading, spacing: 8) {
                        Button("使用当前 Dot 头像…") { controller.useAvatar() }
                        HStack {
                            Button("从图片选择…") { controller.chooseIcon() }
                            Button("恢复默认") { controller.resetIcon() }.disabled(controller.icon == nil && !controller.followsAvatar)
                        }
                    }
                }
                Text("启动和唤起时检查头像。手动设置图标或恢复默认会关闭跟随。")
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
        .formStyle(.grouped).frame(width: 460, height: 520)
    }
}
