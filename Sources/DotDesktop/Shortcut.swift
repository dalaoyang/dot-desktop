import Carbon

@MainActor
final class Shortcut {
    static let codes = ["D": kVK_ANSI_D, "K": kVK_ANSI_K, "J": kVK_ANSI_J, "Space": kVK_Space]
    private var reference: EventHotKeyRef?
    private var handler: EventHandlerRef?
    private var action: (() -> Void)?

    func install(_ key: String, action: @escaping () -> Void) -> Bool {
        if let reference {
            UnregisterEventHotKey(reference)
            self.reference = nil
        }
        self.action = action
        guard let code = Self.codes[key] else { return key.isEmpty }
        if handler == nil {
            var type = EventTypeSpec(eventClass: OSType(kEventClassKeyboard),
                                     eventKind: UInt32(kEventHotKeyPressed))
            let result = InstallEventHandler(GetApplicationEventTarget(), { _, _, context in
                guard let context else { return OSStatus(eventNotHandledErr) }
                let owner = Unmanaged<Shortcut>.fromOpaque(context).takeUnretainedValue()
                MainActor.assumeIsolated { owner.action?() }
                return noErr
            }, 1, &type, Unmanaged.passUnretained(self).toOpaque(), &handler)
            guard result == noErr else { return false }
        }
        let id = EventHotKeyID(signature: 0x444F5453, id: 1)
        return RegisterEventHotKey(UInt32(code), UInt32(controlKey | optionKey), id,
                                   GetApplicationEventTarget(), 0, &reference) == noErr
    }
}
