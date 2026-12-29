(location, css, initial = false) => {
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
    const compoundPath = /^\/dots\/[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}~[a-f\d]{32}\/?$/i;
    const unsafe = [protectedUI, editor, conversation].join(',');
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

    // During /dots → /dots/home → conversation the composer mounts last.
    // Only collapse an unambiguous full-window two-column shell before it exists.
    function loadingLayout(next) {
        if (document.querySelector('dialog, [role="dialog"], [role="alert"], input[type="email"]')) return;
        if ([...document.querySelectorAll(editor)].some(el => el.getClientRects().length)) return;
        const candidates = new Map();
        for (const link of document.querySelectorAll(space)) {
            for (let rail = link.parentElement; rail?.parentElement; rail = rail.parentElement) {
                const shell = rail.parentElement;
                const content = rail.nextElementSibling;
                if (!content || shell.children.length !== 2 || rail.closest(conversation) || !rail.querySelector(plugins) ||
                    rail.querySelectorAll('button, [role="button"]').length < 2 ||
                    rail.matches(unsafe) || rail.querySelector(unsafe)) continue;
                const style = getComputedStyle(shell);
                if (!(style.display.includes('grid') ||
                    (style.display.includes('flex') && style.flexDirection === 'row'))) continue;
                if (shell.clientWidth < innerWidth * 0.8 || shell.clientHeight < innerHeight * 0.7) continue;
                candidates.set(rail, content);
            }
        }
        if (candidates.size === 1) {
            const [[rail, content]] = candidates;
            if (collapse(next, rail, content)) report += '\n加载阶段已隐藏导航';
        }
    }

    function layout() {
        const next = new Map();
        const path = location.pathname;
        const compound = compoundPath.test(path);
        if ((compound || /^\/dots(?:\/home)?\/?$/.test(path)) && !document.querySelector(verification)) {
            report = '路由：Dot 加载中';
            loadingLayout(next);
            if (next.size) return next;
        }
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

    // One native request per committed document. No page data crosses the bridge.
    let pending = null;
    function finishReady(state) {
        if (!pending) return;
        const request = pending;
        pending = null;
        cancelAnimationFrame(request.frame);
        document.removeEventListener('DOMContentLoaded', schedule);
        request.resolve(state);
    }

    function whenReady() {
        finishReady('cancelled');
        return new Promise(resolve => {
            pending = { resolve, frame: 0, samples: 0 };
            document.addEventListener('DOMContentLoaded', schedule, { once: true });
            update();
        });
    }

    function visible(el) {
        const rect = el.getBoundingClientRect();
        return rect.width > 1 && rect.height > 1 && getComputedStyle(el).visibility === 'visible';
    }

    function checkReadiness() {
        const request = pending;
        if (!request) return;
        const path = location.pathname;
        const entry = /^\/dots(?:\/home)?\/?$/.test(path);
        const action = verification + ', dialog[open], [role="dialog"], [role="alertdialog"], [role="alert"], ' +
            'input[type="email"], input[autocomplete="username"], iframe[src*="challenges.cloudflare.com"], ' +
            'form[action*="login"], [data-testid*="approval"], [data-testid*="onboarding"]';
        if (!enabled || (!entry && !compoundPath.test(path)) ||
            [...document.querySelectorAll(action)].some(visible)) return finishReady('bypass');

        // A collapsed loading shell at /dots or /dots/home is never sufficient.
        const content = [...marked].find(([, kind]) => kind === 'content')?.[0];
        const input = content && [...content.querySelectorAll(editor)].find(el =>
            visible(el) && !el.closest('[hidden], [inert], [aria-hidden="true"], ' + conversation));
        const rail = content && [...marked].find(([el, kind]) =>
            kind === 'hide' && el.parentElement === content.parentElement &&
            el.querySelector(space) && el.querySelector(plugins))?.[0];
        if (entry || document.readyState === 'loading' || !input || !rail ||
            rail.getClientRects().length || !visible(content) ||
            [...document.querySelectorAll(sidebar + ', ' + space + ', ' + plugins)].some(el =>
                !content.contains(el) && visible(el))) {
            request.samples = 0;
            return;
        }
        // Compare the same nodes and geometry across painted frames. A React
        // remount or animated sidebar restarts sampling without a fixed sleep.
        if (!request.frame) request.frame = requestAnimationFrame(() => {
            request.frame = 0;
            if (pending !== request) return;
            if (!content.isConnected || !input.isConnected || !rail.isConnected ||
                location.pathname !== path || rail.getClientRects().length || !visible(input)) {
                request.samples = 0;
                return update();
            }
            const { x, width, height } = content.getBoundingClientRect();
            const geometry = [x, width, height, input.getBoundingClientRect().width].join(',');
            if (request.content === content && request.input === input && request.rail === rail &&
                request.geometry === geometry) request.samples++;
            else Object.assign(request, { content, input, rail, geometry, samples: 1 });
            if (request.samples >= 3 && !frame) finishReady('ready');
            else update();
        });
    }

    function update() {
        cancelAnimationFrame(frame);
        frame = 0;
        try { apply(enabled ? layout() : new Map()); }
        catch { report = '结构不兼容'; apply(new Map()); }
        checkReadiness();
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

    // Explicit native command only. Never fetch a URL or rasterize the page.
    function avatar() {
        if (!compoundPath.test(location.pathname) || document.querySelector(verification)) return null;
        const exclude = conversation + ', dialog, [role="dialog"], form, aside, nav, [contenteditable], [aria-hidden="true"]';
        const images = [...document.querySelectorAll('img, canvas')].filter(el => {
            if (el.closest(exclude) || getComputedStyle(el).visibility !== 'visible') return false;
            const rect = el.getBoundingClientRect();
            if (!rect.width || !rect.height || rect.top < 0 || rect.bottom > innerHeight * 0.25 ||
                Math.abs(rect.left + rect.width / 2 - innerWidth / 2) > innerWidth * 0.10) return false;
            let header = false;
            for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
                const style = getComputedStyle(node);
                if (/auto|scroll/.test(style.overflowY) && node.scrollHeight > node.clientHeight) return false;
                if (node.matches('header, [role="banner"], ' + dot) ||
                    ['fixed', 'sticky', 'absolute'].includes(style.position)) {
                    const bounds = node.getBoundingClientRect();
                    if (bounds.top >= 0 && bounds.bottom <= innerHeight / 3 &&
                        (node.matches('button, [role="button"]') || node.querySelector('button, [role="button"]'))) header = true;
                }
            }
            return header;
        });
        if (images.length !== 1) return null;
        const source = images[0];
        const width = source.naturalWidth || source.width, height = source.naturalHeight || source.height;
        if (!width || !height) return null;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 512;
        const scale = 512 / Math.max(width, height);
        try {
            const ctx = canvas.getContext('2d');
            ctx.drawImage(source, (512 - width * scale) / 2, (512 - height * scale) / 2, width * scale, height * scale);
            if (!ctx.getImageData(0, 0, 512, 512).data.some((v, i) => i % 4 === 3 && v)) return null;
            return canvas.toDataURL('image/png').split(',')[1];
        } catch { return null; }
    }

    globalThis.dotDesktopFocus = {
        avatar, whenReady, cancelReady: () => finishReady('cancelled'),
        set,
        status: () => enabled ? report + '\n适配：' + (marked.size ? '已应用' : '保留原网页') : '完整网页模式'
    };
    if (initial && !window.opener) set(true);
}
