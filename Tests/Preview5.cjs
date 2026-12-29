// Local fake transport only. Never starts a CLI or reads a real workspace.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
async function test(page) {
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.setDefaultTimeout(4000);
    await page.addInitScript(()=>{
        window.sent=[];
        window.webkit={messageHandlers:{spaces:{postMessage:m=>window.sent.push(m)}}};
    });
    const emit=(...args)=>page.evaluate(args=>window.receive(...args),args);
    const last=op=>page.evaluate(op=>window.sent.filter(m=>m.op===op).at(-1),op);
    const click=s=>page.click(s);
    const text=s=>page.textContent(s);
    await page.goto(process.env.SPACES_URL || "http://127.0.0.1:8310");
    const legacy="旧任务\n不能丢失的原始说明";
    await emit("load",JSON.stringify({version:1,spaces:[
        {id:"project",demo:false,cwd:"/project",name:"研发",parts:["list","sessions"],docs:[],tasks:[
            {id:"old",title:legacy,thread:"old-thread",state:"done",log:["你 · "+legacy]}]},
        {id:"sample",demo:true,cwd:"",name:"演示",parts:["list","sessions"],docs:[],tasks:[
            {id:"example",title:"合成任务",state:"review",log:["模拟 · 等待"]}]}
    ]}));
    assert.equal(await text(".task b"),"旧任务");
    assert.equal((await last("badge")).value,"1");
    assert.doesNotMatch(await text("#recent"),/合成任务/);
    const prompt="## 任务标题：修复缓存。请保留全部要求\n不要改动其他模块";
    let key,turnId;
    const send=msg=>emit("line",JSON.stringify(msg),key);
    const event=(method,params,id)=>send({method,id,params:{threadId:"thread",turnId,...params}});
    async function start(form,input,id) {
        await page.fill(form+" textarea",input);
        await click(form+" .primary");
        key=(await last("start")).key;
        turnId=id;
        await send({id:1,result:{}});
        await send({id:4,result:{requiresOpenaiAuth:false}});
        const msg=JSON.parse((await last("send")).value);
        if(form==="#reply") assert.equal(msg.params.threadId,"thread");
        await send({id:2,result:{thread:{id:"thread"},cwd:"/project",sandbox:{type:"readOnly",networkAccess:false},
            approvalPolicy:"on-request",approvalsReviewer:"user"}});
        assert.equal(JSON.parse((await last("send")).value).params.input[0].text,input);
        await send({id:3,result:{turn:{id}}});
        await event("turn/started",{turn:{id}});
    }
    await start("#composer",prompt,"one");
    assert.equal(await text("#detail h2"),"修复缓存");
    assert.equal(await text("article details pre"),prompt);
    const changes=[{path:"cache.swift",diff:"+proposal\n+last line",kind:{type:"update"}}];
    await event("item/started",{item:{type:"fileChange",id:"file",changes}});
    await event("item/fileChange/requestApproval",{itemId:"file"},5);
    await emit("navigate","inbox");
    assert.equal(await page.locator(".entry").count(),2);
    assert.equal(await page.locator("#scope option").count(),2);
    await click(".entry.review");
    await click("[data-page=files]");
    assert.match(await text("#actions pre"),/proposal\n\+last line/);
    assert.match(await text("#files"),/待批提案 · 1.*暂无变更证据/s);
    await click("#actions .primary");
    assert.deepEqual(JSON.parse((await last("send")).value),{id:5,result:{decision:"accept"}});
    assert.equal(await text("#detail h2"),"修复缓存");
    assert.doesNotMatch(await text("#files"),/proposal/);
    await event("turn/diff/updated",{diff:"+applied"});
    assert.match(await text("#files"),/applied/);
    await click("#next");
    assert.equal(await text("#detail h2"),"旧任务");
    await click("[data-page=report]");
    assert.match(await text("#report"),/没有可核对/);
    await emit("navigate","spaces");
    await click(".task.active");
    const item={id:"cmd",type:"commandExecution",command:"swift test --filter Cache",status:"failed",exitCode:1};
    for(let i=0;i<2;i++) await event("item/completed",{item});
    assert.doesNotMatch(await page.innerText("article"),/swift test/);
    await click("article > details:last-child summary");
    assert.match(await page.innerText("article"),/swift test/);
    const reply=["## 核对结果","| 模块 | 状态 |","| --- | --- |","| **缓存** | 待复核 |",
        "```swift","let count = 1","```","<img src=x onerror=alert(1)>","[open](javascript:alert(1))"].join("\n");
    await event("item/completed",{item:{id:"m",type:"agentMessage",text:reply}});
    await event("turn/completed",{turn:{id:turnId,status:"completed"}});
    assert.equal(await text("article td strong"),"缓存");
    assert.equal(await text("article .keyword"),"let");
    assert.equal(await page.locator("article img,article a,article script").count(),0);
    assert.match(await text("article"),/<img/);
    await click("[data-page=report]");
    assert.match(await text("#report"),/用户未验收.*swift test · 按命令文本识别.*退出码 1.*1 项命令失败/s);
    assert.equal(await page.locator("#report details").count(),1);
    await page.screenshot({path:"/tmp/preview5.png"});
    await click("#actions .primary");
    assert.match(await text("#report"),/用户已确认/);
    const json=(await last("save")).value;
    assert.equal(JSON.parse(json).spaces[0].tasks[1].title,legacy);
    await page.reload();
    await emit("load",json);
    await click(".task.accepted");
    await click("[data-page=report]");
    assert.match(await text("#report"),/退出码 1/);
    await start("#reply","继续","two");
    assert.doesNotMatch(await text("#report"),/退出码 1|用户已确认/);
    await click("[data-page=files]");
    assert.match(await text("#files"),/暂无变更证据.*历史变更.*applied/s);
    assert.deepEqual(errors,[]);
}
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
    try {await test(await browser.newPage({viewport:{width:1280,height:820}}));console.log("Preview 5 offline checks passed")}
    finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
