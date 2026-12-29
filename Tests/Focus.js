async (install, css) => {
    const assert = (value, label) => { if (!value) throw Error(label); };
    const find = s => document.querySelector(s);
    const visible = s => !!find(s).getClientRects().length;
    const tick = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    // Simulate WKWebView URL observation with an offline location object.
    const url = new URL('https://chatgpt.com/dots');
    let active = 0;
    const Observer = window.MutationObserver;
    window.MutationObserver = class extends Observer {
        observe(...args) { active++; super.observe(...args); }
        disconnect() { active--; super.disconnect(); }
    };
    install(new URL('https://chatgpt.com.example.org/dots'), css);
    assert(!window.dotDesktopFocus, 'external origin');
    install(url, css);
    install(url, css);
    const focus = window.dotDesktopFocus;
    const input = find('textarea');
    input.value = 'draft';
    find('#list').scrollTop = 42;
    function check() {
        assert(!visible('#rail') && !visible('header > button'), 'navigation');
        assert(find('main').offsetWidth === find('#shell').offsetWidth, 'width');
        for (const s of ['#menu', '#tools', '#attach', '#send', 'textarea', '[data-testid=approval]', '#dialog'])
            assert(visible(s), s);
        assert(active === 1 && document.adoptedStyleSheets.length === 1, 'single installation');
    }
    function restored() {
        assert(visible('#rail') && visible('header > button'), 'restore');
        assert(!find('[data-dot-desktop]') && !document.adoptedStyleSheets.length, 'cleanup');
    }
    for (let i = 0; i < 10; i++) {
        focus.set(true);
        check();
        focus.set(false);
        restored();
        assert(!active && input.value === 'draft' && find('#list').scrollTop === 42, 'state');
    }
    for (const path of ['/', '/login', '/auth/login', '/oauth', '/dots/mfa', '/sso', '/challenge', '/projects']) {
        url.pathname = path;
        focus.set(true);
        restored();
    }
    url.pathname = '/dots';
    find('#shell').style.cssText = 'display:grid;grid-template-columns:120px 1fr;gap:12px';
    focus.set(true);
    check();
    find('#rail').insertAdjacentHTML('beforeend', '<aside id="stage-sidebar-tiny-bar"></aside>');
    await tick();
    check();
    find('#rail').insertAdjacentHTML('beforeend', '<div id="unrelated">T</div>');
    await tick();
    assert(visible('#unrelated') && visible('#rail'), 'unknown wrapper');
    find('#unrelated').remove();
    await tick();
    check();
    const rail = find('#rail');
    rail.remove();
    await tick();
    find('#shell').prepend(rail.cloneNode(true));
    for (const node of document.querySelectorAll('#rail, #rail *')) node.removeAttribute('data-dot-desktop');
    await tick();
    check();
    input.id = 'unknown';
    await tick();
    restored();
    input.id = 'prompt-textarea';
    url.pathname = '/c/example';
    focus.set(true);
    check();
    find('[data-testid=dot-header]').remove();
    await tick();
    restored();
    url.pathname = '/dots';
    input.insertAdjacentHTML('afterend', '<input type="password">');
    focus.set(true);
    restored();
    focus.set(false);
    return 'PASS';
}
