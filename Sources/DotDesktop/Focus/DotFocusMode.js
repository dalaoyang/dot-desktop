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
    const editor = 'textarea:not(:disabled):not([readonly]), [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]';
    const conversation = 'article, [role="log"], [role="feed"], [role="alertdialog"], [data-message-author-role], [data-testid^="conversation-turn-"], [data-testid*="approval"]';
    const navLink = path => [path, location.origin + path].flatMap(url =>
        ['a[href="' + url + '"]', 'a[href="' + url + '/"]', 'a[href^="' + url + '?"]']).join(',');
    const space = navLink('/space'), plugins = navLink('/plugins');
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
        const main = document.querySelector('main, [role="main"]') ||
            [...next, ...marked].find(([, kind]) => kind === 'content')?.[0];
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

    function collapse(next, rail, content) {
        const shell = rail.parentElement;
        const style = getComputedStyle(shell);
        if (style.display.includes('grid')) {
            if (shell.children.length !== 2 || !/^[\d.]+px [\d.]+px$/.test(style.gridTemplateColumns)) return false;
            next.set(shell, 'grid');
        }
        next.set(rail, 'hide');
        next.set(content, 'content');
        return true;
    }

    // On the compound Dot route the app can use anonymous divs for both columns.
    // Require a separate navigation branch before the editor, never a link in a turn.
    function compoundLayout(next) {
        const inputs = [...document.querySelectorAll(editor)].filter(el =>
            el.getClientRects().length && getComputedStyle(el).visibility === 'visible' &&
            !el.closest('dialog, [role="dialog"], [hidden], [inert], [aria-hidden="true"], ' + conversation));
        const candidates = new Map();
        let pair = false, guarded = false;
        for (const input of inputs) {
            for (let content = input.parentElement; content?.parentElement; content = content.parentElement) {
                if (content.closest('form') || !content.querySelector('button, [role="button"]')) continue;
                for (let rail = content.previousElementSibling; rail; rail = rail.previousElementSibling) {
                    if (!rail.querySelector(space) || !rail.querySelector(plugins)) continue;
                    pair = true;
                    const unsafe = [protectedUI, editor, conversation].join(',');
                    if (rail.matches(unsafe) || rail.querySelector(unsafe) ||
                        rail.querySelectorAll('button, [role="button"]').length < 2) {
                        guarded = true;
                        continue;
                    }
                    candidates.set(rail, content);
                }
            }
        }
        report += '\n可见编辑器：' + (inputs.length ? '有' : '无') +
            '　同级导航链接：' + (pair ? '有' : '无') +
            '\n保护规则触发：' + (guarded ? '是' : '否') +
            '　唯一侧栏：' + (candidates.size === 1 ? '是' : '否');
        if (candidates.size !== 1) return;
        const [[rail, content]] = candidates;
        if (collapse(next, rail, content)) hideControls(next, content);
    }

    function layout() {
        const next = new Map();
        const path = location.pathname;
        const compound = /^\/dots\/[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}~[a-f\d]{32}\/?$/i.test(path);
        if (compound) {
            report = '路由：Dot 复合对话';
            if (document.querySelector(verification)) report += '\n验证或异常页面';
            else compoundLayout(next);
            return next;
        }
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
            if (!collapse(next, rail, content)) continue;
            next.set(el, 'hide');
        }
        hideControls(next, main);
        return next;
    }

    function hideControls(next, main) {
        for (const el of document.querySelectorAll(controls)) {
            if (el.closest('dialog, [role="dialog"], [role="menu"], aside, article, form, ' + dot)
                || el.querySelector(protectedUI)) continue;
            if (el.closest('header, [role="banner"], #page-header') ||
                (!main.contains(el) && el.matches('[data-testid="open-sidebar-button"], [data-testid="global-navigation"]')))
                next.set(el, 'hide');
        }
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
                    attributeFilter: ['id', 'data-testid', 'role', 'hidden', 'inert', 'type', 'autocomplete', 'contenteditable', 'href', 'aria-hidden', 'disabled', 'readonly'] });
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
