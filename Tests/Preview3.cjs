// Local workspace only. Neither Dot nor the CLI is loaded by this test.
const assert = require("node:assert/strict");
const {chromium} = require("playwright");

async function check(browser) {
    const page=await browser.newPage({viewport:{width:1280,height:800}});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.setDefaultTimeout(3500);
    const click=selector=>page.click(selector);
    const show=async selector=>assert.ok(await page.isVisible(selector),selector);
    const hide=async selector=>assert.ok(!await page.isVisible(selector),selector);
    const nav=action=>page.evaluate(action=>window.receive("navigate",action),action);
    const url=process.env.SPACES_URL || "http://127.0.0.1:8310";
    await page.goto(url);
    await click("#demo");
    await hide("#queue");
    await hide("#detail");
    await click(".task.review");
    await show("#detail");
    await page.screenshot({path:"/tmp/p3-light.png"});
    const drag=await page.locator("#drag").boundingBox();
    await page.mouse.move(drag.x+3,drag.y+80);
    await page.mouse.down();
    await page.mouse.move(drag.x-55,drag.y+80);
    await page.mouse.up();
    assert.ok((await page.locator("#detail").boundingBox()).width>440);
    await click("#expand");
    await hide("main");
    await click("#expand");
    await click("#theme");
    await click("#views button:last-child");
    await show(".column");
    await page.screenshot({path:"/tmp/p3-dark.png"});
    await click("#docsTab");
    await click('#tasks button:has-text("添加笔记")');
    await page.fill("#notes input","规范");
    await page.fill("#notes textarea","不要执行 <script>bad()</script>");
    await click("#saveNote");
    await click("#reference");
    await click("#refs .row");
    assert.match(await page.inputValue("#composer textarea"),/bad/);
    await click("#activityTab");
    await click(".task.done");
    await page.fill("#reply textarea","修改草稿");
    await click(".task.blocked");
    assert.equal(await page.inputValue("#reply textarea"),"");
    await click(".task.done");
    assert.equal(await page.inputValue("#reply textarea"),"修改草稿");
    await click("#inbox");
    await click("#examples");
    await hide("#workspace");
    await click("#next");
    await show("#detail");
    await page.keyboard.press("Control+k");
    await page.fill("#find input","冷启动");
    await page.keyboard.press("Enter");
    await show("#workspace");
    assert.match(await page.textContent("#detail h2"),/冷启动/);
    await click("#actions button");
    await page.reload();
    assert.match(await page.inputValue("#composer textarea"),/bad/);
    await click(".task.done:has-text('发布说明')");
    assert.equal(await page.inputValue("#reply textarea"),"修改草稿");
    await page.setViewportSize({width:650,height:630});
    await click("#close");
    await click("#side");
    await show("aside");
    await click("nav button");
    await hide("aside");

    // Fake native message transport, with an empty transfer sheet and explicit target.
    await page.addInitScript(()=>{
        window.sent=[];
        window.webkit={messageHandlers:{spaces:{postMessage:m=>sent.push(m)}}};
    });
    await page.reload();
    const sample=JSON.stringify({version:1,spaces:[
        {id:"real",name:"研发",cwd:"/tmp/project",parts:["list"],demo:false,tasks:[],docs:[]},
        {id:"demo",name:"演示",cwd:"",parts:["list"],demo:true,tasks:[],docs:[]}
    ]});
    await page.evaluate(data=>window.receive("load",data),sample);
    const starts=()=>page.evaluate(()=>sent.filter(m=>m.op==="start").map(m=>m.value));
    await nav("transfer");
    assert.equal(await page.inputValue("#transfer textarea"),"");
    await page.fill("#transfer textarea","私人草稿");
    await page.selectOption("#transfer select","real");
    await click("#transfer .dismiss");
    assert.deepEqual(await starts(),[]);
    for (const id of ["demo","real"]) {
        await nav("transfer");
        assert.equal(await page.inputValue("#transfer textarea"),"");
        await page.fill("#transfer textarea","主动提交的文字");
        assert.ok(await page.isDisabled("#confirm"));
        await page.selectOption("#transfer select",id);
        assert.deepEqual(await starts(),[]);
        await click("#confirm");
        assert.deepEqual(await starts(),id==="demo"?[]:["/tmp/project"]);
    }
    await show(".task.pending");
    assert.ok(!await page.isVisible("#actions .primary"));
    assert.deepEqual(errors,[]);
    console.log("Preview 3 interactions passed");
}
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
    try {await check(browser)} finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
