import SwiftUI

enum SectionID: String, CaseIterable {
    case dot, spaces, inbox

    var symbol: String {
        switch self {
        case .dot: "bubble.left"
        case .spaces: "square.grid.2x2"
        case .inbox: "tray"
        }
    }
}

struct Shell: View {
    @ObservedObject var controller: Controller

    @Environment(\.openSettings) private var openSettings

    var body: some View {
        VStack(spacing: 0) {
            bar
            Divider()
            GeometryReader { proxy in
                let chat = controller.section == .dot
                let overlay = controller.inspector && proxy.size.width < 1000
                let width = controller.wideReview ? proxy.size.width : min(420, proxy.size.width)
                // The two original WebViews stay mounted with independent data stores.
                ZStack(alignment: .trailing) {
                    Chat(page: controller.page)
                        .padding(.trailing, controller.inspector && !controller.wideReview && !overlay ? width : 0)
                        .opacity(chat ? 1 : 0)
                        .allowsHitTesting(chat && !controller.wideReview)
                        .accessibilityHidden(!chat || controller.wideReview)
                    WebContent(view: controller.spaces.page)
                        .frame(width: controller.inspector ? width : proxy.size.width)
                        .shadow(color: .black.opacity(overlay ? 0.12 : 0), radius: 12)
                        .opacity(chat && !controller.inspector ? 0 : 1)
                        .allowsHitTesting(!chat || controller.inspector)
                        .accessibilityHidden(chat && !controller.inspector)
                }
            }
        }
        .onChange(of: controller.settingsRequest) { _, _ in openSettings() }
    }

    private var bar: some View {
        HStack(spacing: 12) {
            if controller.section == .dot {
                Button { controller.command("transfer") } label: {
                    Label("新任务", systemImage: "square.and.pencil")
                }.help("手动输入或粘贴文字，经确认后创建任务")
            } else {
                Button { controller.command("sidebar") } label: {
                    Image(systemName: "sidebar.left")
                }.help("切换侧栏")
            }
            Spacer(minLength: 0)
            Picker("切换视图", selection: Binding(get: { controller.section }, set: { controller.open($0) })) {
                ForEach(SectionID.allCases, id: \.self) { item in
                    let count = item == .inbox && controller.pendingCount > 0 ? " \(controller.pendingCount)" : ""
                    Text(item.rawValue.capitalized + count).tag(item)
                }
            }.labelsHidden().pickerStyle(.segmented).fixedSize()
            Spacer(minLength: 0)
            Button { controller.command("search") } label: {
                Image(systemName: "magnifyingglass")
            }.help("搜索空间和任务 ⌘K")
            if controller.section == .dot {
                Button { controller.toggleInspector() } label: {
                    Image(systemName: "sidebar.right")
                        .foregroundStyle(controller.inspector ? Color.accentColor : Color.primary)
                }.help("显示或收起任务详情")
            }
            Menu {
                Button("跟随系统") { controller.setAppearance(nil) }
                Button("浅色") { controller.setAppearance(false) }
                Button("深色") { controller.setAppearance(true) }
                Divider()
                SettingsLink { Text("设置…") }
            } label: {
                Image(systemName: "ellipsis.circle")
            }.menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize().help("外观与设置")
        }.buttonStyle(.borderless).padding(.horizontal, 14).frame(height: 44)
    }
}
