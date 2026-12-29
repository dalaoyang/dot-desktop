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
    let reads = 0;
    const original = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function(...args) {
        reads++;
        return original.apply(this, args);
    };
    assert(await focus.checkAvatar(false) === 'offer' && !reads, 'no pixels before consent');
    const first = await focus.checkAvatar(true);
    assert(first.image.startsWith('iVBOR'), 'first sync');
    avatar.getContext('2d').clearRect(0, 0, 16, 16);
    const changed = await focus.checkAvatar(true);
    assert(changed.image !== first.image, 'canvas changes');
    const switching = focus.checkAvatar(true);
    url.pathname = path.slice(0, -1) + 'b';
    assert(!await switching, 'discard stale check during account transition');
    url.pathname = path;
    chat.insertAdjacentHTML('beforeend', '<div role="dialog">X</div>');
    assert(!await focus.checkAvatar(true) && !await focus.checkAvatar(false), 'no account picker sync or offer');
    chat.lastElementChild.remove();
    chat.insertAdjacentHTML('beforeend', '<textarea></textarea>');
    assert(!await focus.checkAvatar(true), 'ambiguous editor');
    chat.lastElementChild.remove();
    const image = new Image(32, 32);
    image.src = avatar.toDataURL();
    await image.decode();
    avatar.replaceWith(image);
    const loaded = await focus.checkAvatar(true);
    const before = reads;
    assert(loaded.version && loaded.image === changed.image, 'same PNG across sources');
    assert(await focus.checkAvatar(true, loaded.version) === 'unchanged' && reads === before,
        'repeated wake skips image read');
    avatar.getContext('2d').fillRect(0, 0, 32, 32);
    image.src = avatar.toDataURL();
    await image.decode();
    await tick();
    const updated = await focus.checkAvatar(true, loaded.version);
    assert(updated.version !== loaded.version && updated.image !== loaded.image, 'image reloaded in place');
    image.replaceWith(avatar);
    CanvasRenderingContext2D.prototype.drawImage = original;
    focus.set(false);
    chat.style.position = 'relative';
    chat.style.flex = '1';
    nav.style.width = '30%';
    find('header').style.position = 'absolute';
    assert((await focus.checkAvatar(true))?.image, 'full mode centers on chat, not window');
    chat.style.position = '';
    chat.style.flex = '';
    find('header').style.position = 'fixed';
    focus.set(true);
    avatar.parentElement.append(avatar.cloneNode());
    assert(!focus.avatar() && !await focus.checkAvatar(true), 'ambiguous avatar');
    avatar.nextElementSibling.remove();
    url.pathname = '/login';
    focus.set(true);
    assert(!focus.avatar() && nav.offsetWidth, 'no login capture');
    url.pathname = path;
    find('header').remove();
    find('article canvas').getContext('2d').fillRect(0, 0, 20, 20);
    assert(!focus.avatar() && !await focus.checkAvatar(true), 'no message capture');
    // Live layout shape, with a synthetic local sprite and a sibling hit target.
    chat.innerHTML = '<button>Other</button><textarea></textarea>' +
        '<div id="cluster" style="position:absolute;top:0;left:50%;transform:translateX(-50%);width:90px;height:88px">' +
        '<div aria-hidden="true" style="pointer-events:none;position:absolute;left:19px;top:2px;width:52px;height:56px;' +
        'background-size:800% 1100%;background-image:url(' + avatar.toDataURL() + ')"></div>' +
        '<button style="position:absolute;left:14px;top:0;width:62px;height:82px;background:transparent">' +
        '<svg style="position:absolute;bottom:0;left:30px" width="16" height="16"></svg></button></div>';
    await tick();
    const cluster = find('#cluster'), sprite = cluster.firstElementChild;
    assert(await focus.checkAvatar(false) === 'offer' && !find('[popover]'), 'sprite needs consent');
    const tile = await focus.checkAvatar(true);
    assert(tile?.rect[2] === 52 && tile.rect[3] === 56 && focus.validateCapture(tile.id), 'isolated sprite tile');
    assert(getComputedStyle(find('[popover]')).backgroundColor === 'rgb(250, 250, 250)', 'opaque background');
    const bridge = window.webkit?.messageHandlers?.fixtureTile;
    if (bridge) assert(await bridge.postMessage(tile.rect), 'WebKit sprite snapshot');
    assert(!await focus.blackMatte('wrong'), 'another request cannot switch mattes');
    assert(await focus.blackMatte(tile.id), 'black matte');
    const surface = find('[popover]');
    assert(getComputedStyle(surface).backgroundColor === 'rgb(0, 0, 0)', 'opaque second matte');
    assert(!await focus.blackMatte(tile.id), 'only one switch per frame');
    surface.style.setProperty('background-color', 'transparent', 'important');
    assert(!focus.validateCapture(tile.id), 'never allow a transparent web snapshot');
    surface.style.setProperty('background-color', 'black', 'important');
    assert(focus.validateCapture(tile.id), 'restore isolated surface');
    url.pathname = '/login';
    assert(!focus.validateCapture(tile.id), 'reject stale capture');
    focus.endCapture(tile.id);
    assert(!find('[popover]'), 'release surface');
    url.pathname = path;
    sprite.style.transform = 'scale(1.17)';
    sprite.style.backgroundPosition = '50% 50%';
    assert(tile.version && await focus.checkAvatar(true, tile.version) === 'unchanged' &&
        !find('[popover]'), 'sprite animation does not re-snapshot');
    focus.forgetAvatar();
    const scaled = await focus.checkAvatar(true, tile.version);
    assert(scaled?.version !== tile.version, 'manual override invalidates sprite cache');
    assert(scaled?.rect[2] === 52 && scaled.rect[3] === 56, 'normalize sprite animation');
    const cover = document.createElement('div');
    cover.style.cssText = 'position:fixed;inset:0;z-index:999';
    document.body.append(cover);
    assert(!focus.validateCapture(scaled.id), 'occlusion');
    focus.endCapture(scaled.id);
    assert(!await focus.checkAvatar(true), 'no obscured snapshot');
    cover.remove();
    avatar.getContext('2d').clearRect(0, 0, 12, 12);
    sprite.style.backgroundImage = 'url(' + avatar.toDataURL() + ')';
    const replacement = await focus.checkAvatar(true, scaled.version);
    assert(replacement?.id && replacement.version !== scaled.version, 'sprite change');
    sprite.style.backgroundImage = 'none';
    assert(!focus.validateCapture(replacement.id), 'stale tile rejected');
    focus.endCapture(replacement.id);
    sprite.style.backgroundImage = 'url(' + avatar.toDataURL() + ')';
    sprite.style.transform = '';
    const group = document.createElement('div');
    group.style.cssText = 'position:relative;margin:6px auto 0;width:62px;height:82px';
    const target = cluster.querySelector('button'), arrow = target.querySelector('svg');
    target.style.left = '0';
    sprite.style.left = '5px';
    sprite.style.top = '0';
    arrow.style.bottom = '6px';
    group.append(sprite, arrow, target);
    cluster.append(group);
    const sibling = await focus.checkAvatar(true);
    assert(sibling?.id && focus.validateCapture(sibling.id), 'sibling chevron and overlay button');
    focus.endCapture(sibling.id);
    nav.remove();
    chat.style.cssText = 'width:100%;margin:0';
    await tick();
    assert(await focus.checkAvatar(false) === 'offer', 'sidebar-free conversation');
    const narrow = await focus.checkAvatar(true);
    assert(narrow?.id && focus.validateCapture(narrow.id), 'sidebar-free snapshot');
    focus.endCapture(narrow.id);
    group.after(arrow);
    assert(!await focus.checkAvatar(true), 'reject chevron outside the smallest group');
    group.prepend(arrow);
    group.append(target.cloneNode());
    assert(!await focus.checkAvatar(true), 'reject duplicate control');
    group.lastElementChild.remove();
    chat.append(document.createElement('textarea'));
    assert(!await focus.checkAvatar(true), 'no rail and multiple editors');
    chat.lastElementChild.remove();
    shell.prepend(nav);
    await tick();
    sprite.style.backgroundSize = 'cover';
    assert(!await focus.checkAvatar(true), 'reject arbitrary decoration');
    sprite.style.backgroundSize = '800% 1100%';
    target.remove();
    assert(!await focus.checkAvatar(true), 'missing hit target');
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
