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

    var body: some View {
        VStack(spacing: 0) {
            bar
            Divider()
            // Keep both views mounted. Dot never receives the workspace script bridge.
            ZStack {
                Chat(page: controller.page)
                    .opacity(controller.section == .dot ? 1 : 0)
                    .allowsHitTesting(controller.section == .dot)
                    .accessibilityHidden(controller.section != .dot)
                WebContent(view: controller.spaces.page)
                    .opacity(controller.section == .dot ? 0 : 1)
                    .allowsHitTesting(controller.section != .dot)
                    .accessibilityHidden(controller.section == .dot)
            }
        }
    }

    private var bar: some View {
        HStack(spacing: 10) {
            if controller.section == .dot {
                Button { controller.command("transfer") } label: {
                    Label("转为任务", systemImage: "plus.square")
                }.help("手动输入或粘贴文字，经确认后创建任务")
            } else {
                Button { controller.command("sidebar") } label: {
                    Image(systemName: "sidebar.left")
                }.help("切换侧栏")
            }
            Spacer(minLength: 0)
            HStack(spacing: 2) {
                ForEach(SectionID.allCases, id: \.self) { item in
                    let selected = controller.section == item
                    Button { controller.open(item) } label: {
                        HStack(spacing: 5) {
                            Image(systemName: item.symbol).foregroundStyle(selected ? Color.teal : Color.secondary)
                            Text(item.rawValue.capitalized)
                            if item == .inbox && controller.pendingCount > 0 {
                                Text(String(controller.pendingCount)).font(.caption.bold())
                                    .padding(.horizontal, 6).padding(.vertical, 2)
                                    .foregroundStyle(.white).background(Color(red: 0.03, green: 0.47, blue: 0.41), in: Capsule())
                            }
                        }.padding(.horizontal, 10).frame(height: 30)
                            .background(selected ? Color(nsColor: .controlBackgroundColor) : Color.clear,
                                        in: RoundedRectangle(cornerRadius: 7))
                            .contentShape(Rectangle())
                    }.accessibilityAddTraits(selected ? .isSelected : [])
                }
            }.fixedSize().padding(3).background(.secondary.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
            Spacer(minLength: 0)
            Button { controller.command("search") } label: {
                Image(systemName: "magnifyingglass")
            }.help("搜索空间和任务 ⌘K")
            Button { controller.toggleTheme() } label: {
                Image(systemName: controller.dark ? "sun.max" : "moon")
            }.help("切换浅色与深色")
        }.buttonStyle(.plain).padding(.horizontal, 16).frame(height: 54)
    }
}
