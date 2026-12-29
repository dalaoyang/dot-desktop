(location, css) => {
    if (location.origin !== "https://chatgpt.com" || globalThis.dotDesktopFocus) return;

    const attr = "data-dot-desktop";
    const composer = '#prompt-textarea, [data-testid="composer-text-input"]';
    const dot = '[data-testid="dot-header"], [data-testid="dots-header"], [data-testid="dot-conversation"], [data-testid="dot-menu"]';
    const sidebar = '#stage-slideover-sidebar, #stage-sidebar-tiny-bar, [data-testid="sidebar"], [data-testid="left-sidebar"]';
    const controls = ['open-sidebar-button', 'close-sidebar-button', 'sidebar-toggle-button',
        'create-new-chat-button', 'search-chats-button', 'chatgpt-logo', 'model-switcher-dropdown-button',
        'global-navigation'].map(id => '[data-testid="' + id + '"]').join(',');
    const protectedUI = [composer, dot, 'main', '[role="main"]', '[role="dialog"]', 'dialog',
        '[role="alert"]', '[data-testid*="approval"]', '[data-message-author-role]'].join(',');
    const verification = 'input[type="password"], input[autocomplete="one-time-code"], #challenge-form, [data-testid="login-button"], [data-testid="signup-button"], [data-testid="error-page"], [data-testid="auth-modal"]';
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    let enabled = false, frame = 0, marked = new Map(), report = "等待页面";
    const events = ['resize', 'popstate', 'pageshow', 'hashchange'];
    const observer = new MutationObserver(records => {
        // Streaming text and Markdown changes inside a turn cannot replace the shell.
        if (records.some(record => !record.target.closest?.('[data-message-author-role]'))) schedule();
    });

    function schedule() {
        if (enabled && !frame) frame = requestAnimationFrame(update);
    }

    function apply(next) {
        if (next.size === marked.size && [...next].every(([el, kind]) =>
            marked.get(el) === kind && el.getAttribute(attr) === kind)) return;

        // Anchor a visible turn across a width change without touching its content.
        const main = document.querySelector('main, [role="main"]');
        let scroll = main?.querySelector('[data-testid^="conversation-turn-"], [data-message-author-role]');
        while (scroll && scroll !== document.body &&
               !/auto|scroll/.test(getComputedStyle(scroll).overflowY)) scroll = scroll.parentElement;
        if (scroll === document.body) scroll = document.scrollingElement;
        const bottom = scroll && scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop <= 1;
        const top = scroll?.getBoundingClientRect().top;
        const anchor = scroll && !bottom && Array.from(scroll.querySelectorAll('[data-testid^="conversation-turn-"], [data-message-author-role]'))
            .find(el => el.getBoundingClientRect().bottom > top);
        const offset = anchor && anchor.getBoundingClientRect().top - top;

        for (const el of marked.keys()) if (!next.has(el)) el.removeAttribute(attr);
        if (!next.size) document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== sheet);
        else if (!marked.size) document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
        for (const [el, kind] of next) if (el.getAttribute(attr) !== kind) el.setAttribute(attr, kind);
        marked = next;
        if (bottom) scroll.scrollTop = scroll.scrollHeight;
        else if (anchor) scroll.scrollTop += anchor.getBoundingClientRect().top - scroll.getBoundingClientRect().top - offset;
    }

    function layout() {
        const next = new Map();
        const path = location.pathname;
        const entry = /^\/dots\/?$/.test(path);
        const detail = /^\/dots\/(?:c\/)?[\w-]+\/?$/.test(path);
        const chat = /^\/c\/[\w-]+\/?$/.test(path);
        report = '路由：' + (entry ? 'Dot 入口' : detail ? 'Dot 子页' : chat ? '通用对话' : '其他');
        if (!(entry || detail || chat) || /\/(auth|login|oauth|sso|mfa|verify|error|challenge|signup)(\/|$)/i.test(path)
            || document.querySelector(verification)) return next;

        const main = document.querySelector('main, [role="main"]');
        const input = main?.querySelector(composer);
        const identity = main?.closest(dot) || main?.querySelector(dot) ||
            document.querySelector('header :is(' + dot + '), header:is(' + dot + ')');
        const side = [...document.querySelectorAll(sidebar)].filter(el => !main?.contains(el));
        const flag = value => value ? '是' : '否';
        report += '\n主区域：' + flag(main) + '　输入框：' + flag(input) +
            '\nDot 标识：' + flag(identity) + '　侧栏：' + flag(side.length);
        if (!input || (!entry && !identity?.getClientRects().length) || !input.getClientRects().length || input.closest('[hidden], [inert], [role="dialog"]')) return next;

        for (const el of side) {
            if (el.closest('dialog, [role="dialog"]') || el.querySelector(protectedUI)) continue;
            // Find the separate branches of the shell, including a sidebar width wrapper.
            let rail = el;
            while (rail.parentElement && !rail.parentElement.contains(main)) rail = rail.parentElement;
            const shell = rail.parentElement;
            if (!shell || rail.contains(main) || rail.querySelector(protectedUI)) continue;
            // Never collapse a wrapper shared with a different panel or banner.
            let branch = el;
            while (branch !== rail && [...branch.parentElement.children].every(
                sibling => sibling === branch || sibling.matches(sidebar)
            )) branch = branch.parentElement;
            if (branch !== rail) continue;
            const content = [...shell.children].find(child => child.contains(main));
            if (!content || !(rail.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
            const display = getComputedStyle(shell).display;
            if (display.includes('grid')) {
                if (shell.children.length !== 2 || !getComputedStyle(shell).gridTemplateColumns.match(/^[\d.]+px [\d.]+px$/)) continue;
                next.set(shell, 'grid');
            }
            next.set(el, 'hide');
            if (rail !== el) next.set(rail, 'hide');
            next.set(content, 'content');
        }
        for (const el of document.querySelectorAll(controls)) {
            if (el.closest('dialog, [role="dialog"], [role="menu"], aside, article, form, ' + dot)
                || el.querySelector(protectedUI)) continue;
            if (el.closest('header, [role="banner"], #page-header') ||
                (!main.contains(el) && el.matches('[data-testid="open-sidebar-button"], [data-testid="global-navigation"]')))
                next.set(el, 'hide');
        }
        return next;
    }

    function update() {
        cancelAnimationFrame(frame);
        frame = 0;
        try { apply(enabled ? layout() : new Map()); }
        catch { report = '结构不兼容'; apply(new Map()); }
    }

    function set(value) {
        if (enabled !== value) {
            enabled = value;
            if (enabled) {
                observer.observe(document, { subtree: true, childList: true, attributes: true,
                    attributeFilter: ['id', 'data-testid', 'role', 'hidden', 'inert', 'type', 'autocomplete'] });
                for (const event of events) addEventListener(event, schedule);
            } else {
                observer.disconnect();
                for (const event of events) removeEventListener(event, schedule);
            }
        }
        update();
    }

    globalThis.dotDesktopFocus = {
        set,
        status: () => enabled ? report + '\n适配：' + (marked.size ? '已应用' : '保留原网页') : '完整网页模式'
    };
}
