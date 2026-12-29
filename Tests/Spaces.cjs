// Run with Node and Playwright. The bridge below never starts a real process.
const assert = require("node:assert/strict");
const {chromium} = require("playwright");
const {pathToFileURL} = require("node:url");
const {resolve} = require("node:path");
const {describe,validate,Run} = require("../Sources/DotDesktop/Spaces/core.js");

function protocol() {
    const sent = [];
    const task = {log:[]};
    const run = new Run(task,"/tmp","hello",m=>sent.push(m));
    run.receive({id:1,result:{}});
    run.receive({id:4,result:{requiresOpenaiAuth:false}});
    run.receive({id:2,result:{cwd:"/tmp",thread:{id:"x"},sandbox:{type:"workspaceWrite"}}});
    assert.equal(task.state,"blocked");
    assert.ok(!sent.some(m=>m.method==="turn/start"));
    const next = new Run(task,"/tmp","retry",m=>sent.push(m));
    next.receive({id:1,result:{}});
    next.receive({id:4,result:{requiresOpenaiAuth:false}});
    next.receive({id:2,result:{cwd:"/tmp",thread:{id:"x"},sandbox:{type:"readOnly"},approvalPolicy:"on-request",approvalsReviewer:"user"}});
    next.receive({id:3,result:{turn:{id:"t"}}});
    const params = {threadId:"x",turnId:"t",itemId:"file"};
    next.receive({method:"item/started",params:{...params,item:{type:"fileChange",id:"file",changes:[{path:"a.md",diff:"+abc"}]}}});
    next.receive({id:4,method:"item/fileChange/requestApproval",params});
    assert.match(task.requests[0].text,/abc/);
    next.decide(4,false);
    assert.equal(sent.at(-1).result.decision,"decline");
    next.receive({id:5,method:"item/permissions/requestApproval",params});
    assert.equal(sent.at(-1).error.code,-32601);
    next.receive({method:"turn/completed",params:{threadId:"x",turn:{id:"t",status:"failed",error:{message:"403"}}}});
    assert.equal(task.state,"blocked");
}
protocol();

async function test(browser) {
    const url = process.env.SPACES_URL || pathToFileURL(resolve("Sources/DotDesktop/Spaces/index.html")).href;
    const page = await browser.newPage({viewport:{width:1100,height:720}});
    const errors = [];
    page.on("pageerror",err=>errors.push(err.message));
    page.setDefaultTimeout(3000);
    const click = selector=>page.click(selector);
    const text = selector=>page.textContent(selector);
    const send = (...args)=>page.evaluate(args=>window.receive(...args),args);
    await page.goto(url);
    await click("#demo");
    await click("#views button:last-child");
    assert.equal(await page.locator(".column").count(),4);
    await page.screenshot({path:"/tmp/spaces.png"});
    await click(".task.review");
    await click("#actions .primary");
    await page.fill("#reply textarea","<script>alert(1)</script>");
    await click("#reply button");
    await click("#actions button:first-of-type");
    await click("#close");
    await page.reload();
    assert.equal(await page.locator(".task.blocked").count(),2);
    await click("#views button:first-child");
    assert.equal(await page.locator("#tasks .task").count(),4);
    await click("#edit");
    await page.fill("#name","Demo");
    await click("#save");
    assert.match(await text("nav"),/Demo/);
    await click("#edit");
    await click("#remove");
    await click("#remove");
    assert.ok(await page.isVisible("#empty"));

    await click("#create");
    await page.fill("#description textarea","新建一个个人事务清单");
    await click("#save");
    assert.match(await text("#mode"),/合成示例/);
    assert.equal(await text("#workspace h1"),"个人事务清单");
    await page.addInitScript(()=>{
        window.messages=[];
        window.webkit={messageHandlers:{spaces:{postMessage:m=>messages.push(m)}}};
    });
    await page.reload();
    await send("load","");
    const last = op=>page.evaluate(op=>messages.filter(m=>m.op===op).at(-1),op);
    async function start(name) {
        await click("#add");
        await page.fill("#description textarea","帮我创建一个 "+name+" 研发工作台，展示正在进行、等待审核、已完成和阻塞的任务");
        await send("folder","/tmp/"+name);
        await click("#save");
        await page.fill("#composer textarea","test "+name);
        await click("#composer .primary");
        const {key} = await last("start");
        const line = obj=>send("line",JSON.stringify(obj),key);
        await line({id:1,result:{}});
        await line({id:4,result:{requiresOpenaiAuth:false}});
        assert.equal(JSON.parse((await last("send")).value).method,"thread/start");
        await line({id:2,result:{cwd:"/tmp/"+name,thread:{id:name},sandbox:{type:"readOnly"},approvalPolicy:"on-request",approvalsReviewer:"user"}});
        await line({id:3,result:{turn:{id:"1"}}});
        await line({method:"turn/started",params:{threadId:name,turn:{id:"1"}}});
        return line;
    }
    const first = await start("HERA");
    const second = await start("OSS");
    const params = {threadId:"HERA",turnId:"1",command:"swift test"};
    await first({id:0,method:"item/commandExecution/requestApproval",params});
    assert.match(await text("nav"),/1/);
    assert.equal(await page.locator(".task.review").count(),0);
    await second({method:"turn/completed",params:{threadId:"HERA",turn:{id:"1",status:"completed"}}});
    assert.equal(await page.locator(".task.done").count(),0);
    await second({method:"item/completed",params:{threadId:"OSS",turnId:"1",item:{type:"agentMessage",text:"OK"}}});
    await second({method:"turn/completed",params:{threadId:"OSS",turn:{id:"1",status:"completed"}}});
    await click(".task.done");
    assert.match(await text("article"),/OK/);
    await click("#close");
    await click("nav button:first-child");
    await click(".task.review");
    await click("#actions .primary");
    assert.deepEqual(JSON.parse((await last("send")).value),{id:0,result:{decision:"accept"}});
    const {value} = await last("save");
    const bad = JSON.parse(value);
    bad.spaces[0].parts.push("script");
    assert.throws(()=>validate(bad));
    await page.reload();
    await send("load",value);
    await click(".task.blocked");
    await page.fill("#reply textarea","continue");
    await click("#reply button");
    await send("line",'{"id":1,"result":{}}',(await last("start")).key);
    await send("line",'{"id":4,"result":{"requiresOpenaiAuth":false}}',(await last("start")).key);
    const resume = JSON.parse((await last("send")).value);
    assert.equal(resume.method,"thread/resume");
    assert.equal(resume.params.threadId,"HERA");
    assert.equal(describe("个人事务清单").parts[0],"list");
    assert.deepEqual(errors,[]);
    console.log("Spaces synthetic checks passed");
}
(async()=>{
    const browser = await chromium.launch({executablePath:process.env.CHROMIUM});
    try { await test(browser); } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
