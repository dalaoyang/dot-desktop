// Synthetic local transport. No Dot content, CLI or real filesystem access.
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const diff=["alpha","beta"].map(name=>[
    "diff --git a/"+name+" b/"+name,"--- a/"+name,"+++ b/"+name,
    "@@ -7,2 +7,3 @@"," context","-before","+after","+<img src=x onerror=alert(1)>"
].join("\n")).join("\n");
const now=Date.now();
const task={id:"task",title:"核对文件变更",state:"done",thread:"thread",latestTurn:"two",updated:now,
    log:["你 · 核对文件变更","completed · swift test","Codex · 已修改两个文件，请核对。","本轮已完成"],
    rounds:[{at:now-10000,id:"one",files:[],diff:"+old"},
        {at:now,id:"two",files:[],diff,commands:[{index:1,status:"completed",exit:0}]}]};
const db={version:1,spaces:[
    {id:"x",demo:false,cwd:"/project",name:"预览项目",parts:["list","sessions"],tasks:[task,
        {id:"earlier",state:"blocked",title:"早先任务",updated:now-86400000,log:["中断"]}],docs:[]},
    {id:"y",demo:true,cwd:"",name:"示例",parts:["list"],tasks:[],docs:[]}
]};
async function test(page) {
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.setDefaultTimeout(4000);
    await page.addInitScript(()=>{
        window.sent=[];
        window.webkit={messageHandlers:{spaces:{postMessage:m=>sent.push(m)}}};
    });
    const emit=(...args)=>page.evaluate(args=>window.receive(...args),args);
    const last=op=>page.evaluate(op=>sent.filter(m=>m.op===op).at(-1),op);
    const click=s=>page.click(s);
    const text=s=>page.textContent(s);
    const visible=async s=>assert.ok(await page.isVisible(s),s);
    await page.goto(process.env.SPACES_URL || "http://127.0.0.1:8310");
    await emit("load",JSON.stringify(db));
    await visible("#report");
    assert.equal(await page.locator(".group").count(),2);
    assert.match(await text("#report"),/已修改两个文件.*退出码 0/s);
    assert.equal(await text("#toInbox b"),"2");
    for(const [selector,ratio] of [["aside",.19],["main",.29],["#detail",.52]]) {
        const box=await page.locator(selector).boundingBox();
        assert.ok(Math.abs(box.width/1280-ratio)<.025);
    }
    await page.fill("#projectSearch","早先");
    assert.equal(await page.locator(".task").count(),1);
    await page.fill("#projectSearch","");
    await page.fill("#reply textarea","草稿不能丢");
    await click("#toInbox");
    await click(".entry.blocked");
    await click("#toSpaces");
    await visible("#report");
    assert.equal(await page.inputValue("#reply textarea"),"草稿不能丢");
    await page.screenshot({path:"/tmp/p6-light.png"});
    await click("#report .fileButton");
    assert.equal(await page.locator("#diffRows details").count(),2);
    assert.match(await text("#diffRows summary"),/alpha \+2 −1/);
    assert.equal(await text("#diffRows .minus i"),"8");
    assert.equal(await page.locator("#diffRows img").count(),0);
    await click("#diffRows summary");
    assert.equal(await page.locator("#diffRows details[open]").count(),1);
    await click('[data-format="split"]');
    await visible("details[open] .split .plus");
    await click('[data-format="raw"]');
    assert.equal(await text("#original"),diff+"\n");
    await click('[data-format="split"]');
    await page.emulateMedia({colorScheme:"dark"});
    await page.screenshot({path:"/tmp/p6-dark.png"});
    await click("#patch .dismiss");
    await visible("#report");
    await click(".diffLink:has-text('历史')");
    assert.equal(await page.locator("#reviewDock button").count(),0);
    await page.keyboard.press("Escape");
    await page.setViewportSize({width:540,height:540});
    await click("#report .fileButton");
    await click('[data-format="split"]');
    await page.screenshot({path:"/tmp/p6-narrow.png"});
    await click('#reviewDock button:has-text("继续讨论")');
    assert.ok(await page.evaluate(()=>document.activeElement===document.querySelector("#reply textarea")));
    await emit("navigate","inspector");
    await page.setViewportSize({width:420,height:540});
    assert.equal(await page.isVisible("main"),false);
    await visible("#reply");
    await click("#report .fileButton");
    assert.equal((await last("route")).value,"wideReview");
    await click("#patch .dismiss");
    await page.waitForFunction(()=>sent.at(-1).value==="restoreInspector");
    await click("#close");
    assert.equal((await last("route")).value,"dismissInspector");
    await emit("navigate","dismissInspector");
    await page.setViewportSize({width:1280,height:800});
    await click("#reply .primary");
    const key=(await last("start")).key;
    const send=m=>emit("line",JSON.stringify(m),key);
    const event=(method,params,id)=>send({method,id,params:{threadId:"thread",turnId:"new",...params}});
    await send({id:1,result:{}});
    await send({id:4,result:{requiresOpenaiAuth:false}});
    assert.equal(JSON.parse((await last("send")).value).params.threadId,"thread");
    await send({id:2,result:{thread:{id:"thread"},cwd:"/project",sandbox:{type:"readOnly",networkAccess:false},
        approvalPolicy:"on-request",approvalsReviewer:"user"}});
    await send({id:3,result:{turn:{id:"new"}}});
    await event("turn/started",{turn:{id:"new"}});
    await click("[data-page=report]");
    assert.doesNotMatch(await text("#report"),/退出码 0|已修改两个文件|用户已确认/);
    assert.match(await text("#report"),/没有可核对/);
    const changes=[{path:"alpha",kind:{type:"update"},diff:"+draft"}];
    for(const id of [7,8]) {
        await event("item/started",{item:{type:"fileChange",id:String(id),changes}});
        await event("item/fileChange/requestApproval",{itemId:String(id)},id);
        await click(".inspectPatch");
        assert.match(await text("#reviewDock pre"),/draft/);
        if(id===7) {
            await click("#reviewDock .primary");
            assert.deepEqual(JSON.parse((await last("send")).value),{id:7,result:{decision:"accept"}});
        } else {
            await event("item/fileChange/patchUpdated",{itemId:"8",changes:[{path:"alpha",diff:"+changed"}]});
            await visible(".task.blocked");
            assert.equal(JSON.parse((await last("send")).value).id,7);
        }
        assert.ok(!await page.isVisible("#patch"));
    }
    assert.deepEqual(errors,[]);
}
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
    try {await test(await browser.newPage({viewport:{width:1280,height:800}})); console.log("Preview 6 offline checks passed")}
    finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
