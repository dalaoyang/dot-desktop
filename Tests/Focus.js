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
    install(url, css, true);
    install(url, css);
    assert(!visible("#rail"), "document-start preference");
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
    // No main, sidebar IDs or test IDs. Both rail variants share a width wrapper.
    const path = '/dots/00000000-0000-0000-0000-000000000000~' + 'a'.repeat(32);
    const links = '<a href="/space">A</a><a href="https://chatgpt.com/plugins">B</a><button>X</button><button>Y</button>';
    document.body.innerHTML = '<div style="display:flex"><div style="width:25%"><div>' + links +
        '</div><div hidden>' + links + '</div></div><div style="margin-left:10%"><button>M</button>' +
        '<div role="log">' + links + '</div><button>A</button><div contenteditable="true">draft</div></div></div>';
    const shell = document.body.firstElementChild;
    const [nav, chat] = shell.children;
    const box = chat.lastElementChild;
    for (const route of ['/dots/home', path.slice(0, -1), path + '/login', '/c/id']) {
        url.pathname = route;
        focus.set(true);
        assert(nav.offsetWidth > 0, 'reject non-Dot route');
    }
    url.pathname = path;
    focus.set(true);
    const compound = () => {
        assert(!nav.offsetWidth && chat.offsetWidth === shell.offsetWidth, 'compound layout');
        assert([...chat.children].every(el => el.getClientRects().length), 'preserve conversation and controls');
        assert(!focus.status().includes('aaaa') && !focus.status().includes('draft'), 'private diagnostics');
    };
    compound();
    focus.set(false);
    assert(nav.offsetWidth && !active && !document.adoptedStyleSheets.length, 'compound restore');
    nav.firstElementChild.hidden = true;
    nav.lastElementChild.hidden = false;
    nav.style.width = '6%';
    box.replaceWith(document.createElement('textarea'));
    focus.set(true);
    compound();
    nav.insertAdjacentHTML('beforeend', '<div data-testid="approval"></div>');
    await tick();
    assert(nav.offsetWidth, 'protect approval');
    nav.lastElementChild.remove();
    await tick();
    compound();
    nav.remove();
    await tick();
    assert(!document.adoptedStyleSheets.length, 'ignore links in conversation');
    shell.prepend(nav);
    await tick();
    compound();
    focus.set(false);
    // The rail arrives before the editor. Inspect it on the first rendering turn.
    url.pathname = '/dots';
    chat.innerHTML = '<div role="progressbar"></div>';
    shell.style.height = '100vh';
    focus.set(true);
    assert(!nav.offsetWidth && chat.offsetWidth === shell.offsetWidth, 'loading shell');
    for (const route of ['/dots/home', path]) {
        url.pathname = route;
        focus.set(true);
        assert(!nav.offsetWidth, 'no sidebar during redirects');
    }
    chat.insertAdjacentHTML('beforeend', '<input type="password">');
    await tick();
    assert(nav.offsetWidth, 'login overrides loading');
    chat.lastElementChild.remove();
    await tick();
    assert(!nav.offsetWidth, 'loading resumes');
    chat.innerHTML = '<header style="position:fixed;top:0;left:50%;transform:translateX(-50%)">' +
        '<button><canvas width="32" height="32"></canvas></button></header>' +
        '<article><canvas width="20" height="20"></canvas></article><textarea></textarea>';
    await tick();
    assert(!nav.offsetWidth, 'handoff to full layout');
    assert(!focus.avatar(), 'empty avatar');
    const avatar = find('header canvas');
    avatar.getContext('2d').fillRect(0, 0, 32, 32);
    assert(focus.avatar()?.startsWith('iVBOR'), 'avatar preview');
    avatar.parentElement.append(avatar.cloneNode());
    assert(!focus.avatar(), 'ambiguous avatar');
    avatar.nextElementSibling.remove();
    url.pathname = '/login';
    focus.set(true);
    assert(!focus.avatar() && nav.offsetWidth, 'no login capture');
    url.pathname = path;
    find('header').remove();
    find('article canvas').getContext('2d').fillRect(0, 0, 20, 20);
    assert(!focus.avatar(), 'no message capture');
    focus.set(false);
    assert(!active && !document.adoptedStyleSheets.length, 'release loading styles');
    // An early shell or even an editor at an intermediate URL is not ready.
    url.pathname = '/dots';
    focus.set(true);
    let result = null;
    const ready = focus.whenReady().then(value => { result = value; });
    await tick();
    assert(!result, 'entry stays covered');
    url.pathname = '/dots/home';
    focus.set(true);
    await tick();
    assert(!result, 'home stays covered');
    url.pathname = path;
    chat.innerHTML = '<div role="progressbar"></div>';
    focus.set(true);
    await tick();
    assert(!result, 'loading layout is not ready');
    nav.remove();
    chat.innerHTML = '<button>M</button><textarea></textarea>';
    await tick();
    assert(!result, 'composer alone cannot reveal');
    shell.prepend(nav);
    await tick();
    assert(!result, 'wait for stable layout');
    chat.replaceChild(document.createElement('textarea'), chat.lastElementChild);
    await tick();
    assert(!result, 'restart after remount');
    await ready;
    assert(result === 'ready' && !nav.offsetWidth, 'hidden and stable');
    for (const markup of ['<input type="password">', '<div role="dialog">D</div>',
        '<div role="alert">E</div>', '<button data-testid="approval">A</button>']) {
        const wait = focus.whenReady();
        chat.insertAdjacentHTML('beforeend', markup);
        assert(await wait === 'bypass', 'allow interaction');
        chat.lastElementChild.remove();
    }
    url.pathname = '/auth/login';
    assert(await focus.whenReady() === 'bypass', 'login navigation');
    url.pathname = '/dots';
    const cancelled = focus.whenReady();
    focus.cancelReady();
    assert(await cancelled === 'cancelled', 'deadline cleanup');
    const switched = focus.whenReady();
    focus.set(false);
    assert(await switched === 'bypass' && !active, 'full mode escape');
    return 'PASS';
}
