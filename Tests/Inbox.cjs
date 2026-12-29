// Synthetic events only. No Codex process, user data, or network service.
const assert = require("node:assert/strict");
const {chromium} = require("playwright");
const {pathToFileURL} = require("node:url");
const {resolve} = require("node:path");
const url = process.env.SPACES_URL || pathToFileURL(resolve("Sources/DotDesktop/Spaces/index.html")).href;
const now = Date.now();
function space(id,name,demo,tasks) {
    return {id,name,demo,cwd:"/tmp/"+id,parts:["board","sessions"],docs:[],
        tasks:tasks.map(([title,state,line,minutes],i)=>({
            id:id+i,title,state,updated:now-minutes*60000,log:["你 · "+title,line],
            ...(demo ? {} : {thread:id+"-thread"})
        }))};
}
async function test(browser) {
    const page = await browser.newPage({viewport:{width:1080,height:680}});
    const errors = [];
    page.on("pageerror",e=>errors.push(e.message));
    page.setDefaultTimeout(3500);
    const click = sel=>page.click(sel);
    const count = async n=>assert.equal(await page.textContent("#inbox b"),String(n));
    const preview = {version:1,spaces:[
        space("a","HERA 研发",true,[
            ["验证离线缓存修复","review","需要允许运行 swift test",2],
            ["排查冷启动耗时","active","正在检查",5],
            ["整理发布说明","done","已汇总本次修复和升级步骤，请核对版本说明",21],
            ["同步接口定义","blocked","缺少测试环境地址，请提供可用地址",58]
        ]),
        space("b","开源贡献",true,[
            ["更新贡献指南","done","已补充本地构建与测试说明，请确认",8],
            ["复现导出失败","review","需要允许运行 swift test",33],
            ["检查文档链接","active","正在检查",10]
        ]),
        space("c","个人事务",true,[
            ["核对差旅清单","blocked","缺少返程日期，暂时无法完成核对",1800]
        ])
    ]};
    await page.goto(url);
    await page.evaluate(db=>localStorage.setItem("spaces-v1",JSON.stringify(db)),preview);
    await page.reload();
    await click("#inbox");
    await count(0);
    await click("#examples");
    const sampleCount=async n=>assert.equal(await page.textContent("#count"),String(n));
    await sampleCount(6);
    assert.match(await page.textContent("#running"),/2 项/);
    await page.mouse.move(0,0);
    await page.screenshot({path:"/tmp/inbox.png"});
    await page.selectOption("#period","1");
    assert.equal(await page.locator(".entry").count(),5);
    await page.selectOption("#scope","a");
    await page.selectOption("#status","done");
    assert.equal(await page.locator(".entry").count(),1);
    await click(".entry");
    await click("#actions .primary");
    await sampleCount(5);
    if(await page.isVisible("#close")) await click("#close");
    await page.reload();
    await count(0);
    await click("#examples");
    await sampleCount(5);
    assert.ok(await page.isVisible("#queue"));
    await click(".entry.blocked");
    await click("#actions .primary");
    await sampleCount(4);

    await click("#source");
    assert.equal(await page.textContent("#workspace h1"),"个人事务");
    if(await page.isVisible("#close")) await click("#close");

    await page.addInitScript(()=>{
        window.messages=[];
        window.webkit={messageHandlers:{spaces:{postMessage:m=>messages.push(m)}}};
    });
    const emit = (...args)=>page.evaluate(args=>window.receive(...args),args);
    const last = op=>page.evaluate(op=>messages.filter(m=>m.op===op).at(-1),op);
    const records = {version:1,spaces:["A","B"].map(id=>space(id,id,false,[["同名任务","blocked","旧记录",1]]))};
    await page.reload();
    await emit("load",JSON.stringify(records));
    async function launch(name,turn,fromInbox=false) {
        if (!fromInbox) {
            await click('nav button:has-text("'+name+'")');
            await click(".task");
        }
        await click('#actions button:has-text("要求修改")');
        await page.locator("#reply textarea").pressSequentially("test");
        await click("#reply button");
        const {key,value} = await last("start");
        assert.equal(value,"/tmp/"+name);
        const line = obj=>emit("line",JSON.stringify(obj),key);
        const threadId = name+"-thread";
        const event = (method,params={},id)=>line({method,id,params:{threadId,turnId:turn,...params}});
        await line({id:1,result:{}});
        await line({id:4,result:{requiresOpenaiAuth:false}});
        const resume = JSON.parse((await last("send")).value);
        assert.equal(resume.method,"thread/resume");
        assert.equal(resume.params.threadId,threadId);
        await line({id:2,result:{cwd:"/tmp/"+name,thread:{id:threadId},sandbox:{type:"readOnly"},approvalPolicy:"on-request",approvalsReviewer:"user"}});
        assert.match(JSON.parse((await last("send")).value).params.input[0].text,/请修改/);
        await line({method:"turn/started",params:{threadId,turn:{id:"old"}}});
        await line({method:"turn/completed",params:{threadId,turn:{id:"old",status:"completed"}}});
        await event("turn/started",{turn:{id:turn}});
        await line({id:3,result:{turn:{id:turn}}});
        if(await page.isVisible("#close")) await click("#close");
        return {
            key,event,
            approve:id=>event("item/commandExecution/requestApproval",{command:"test "+name},id),
            done:()=>event("turn/completed",{turn:{id:turn,status:"completed"}})
        };
    }
    const a = await launch("A","1");
    const b = await launch("B","1");
    await emit("navigate","inbox");
    await count(0);
    await a.approve(0);
    await a.approve(0);
    await b.approve(0);
    await a.event("turn/started",{turn:{id:"1"}});
    await count(2);
    assert.equal(await page.locator(".entry.review").count(),2);
    await click('.entry:has(.origin:text-is("A"))');
    assert.match(await page.textContent("#actions pre"),/test A/);
    await click("#actions .primary");
    assert.equal((await last("send")).key,a.key);
    await a.approve(0);
    await count(1);

    assert.match(await page.textContent("#state"),/进行中/);
    await click("#next");
    assert.match(await page.textContent("#actions pre"),/test B/);
    await click("#actions button:first-of-type");
    assert.deepEqual(JSON.parse((await last("send")).value),{id:0,result:{decision:"decline"}});
    assert.equal((await last("send")).key,b.key);
    if(await page.isVisible("#close")) await click("#close");
    await count(0);
    for (const r of [a,b]) {
        await r.event("item/completed",{item:{type:"agentMessage",id:"msg",text:"结果"}});
        await r.done();
        await r.done();
    }
    await count(2);
    await click('.entry:has(.origin:text-is("B"))');
    assert.match(await page.textContent("article"),/结果/);
    await click("#actions .primary");
    await count(1);

    const retry = await launch("A","2",true);
    await emit("error","old transport",a.key);
    await a.done();
    await retry.event("turn/completed",{turnId:"1",turn:{id:"1",status:"completed"}});
    await count(0);
    await retry.approve(1);
    await retry.event("serverRequest/resolved",{requestId:1});
    await retry.approve(1);
    await count(0);
    await retry.approve(2);
    await retry.done();
    await count(1);
    assert.match(await page.textContent(".entry.blocked"),/失效/);
    await click(".entry");
    const again = await launch("A","3",true);
    await again.approve(7);
    const saved = JSON.parse((await last("save")).value);
    assert.equal(saved.spaces.flatMap(s=>s.tasks).length,2);
    await page.reload();
    await emit("load",JSON.stringify(saved));
    await count(1);
    assert.equal(await page.locator(".entry.review").count(),0);
    assert.match(await page.textContent(".entry.blocked"),/中断/);
    assert.equal(await last("start"),undefined);
    await click(".entry");
    const disconnected = await launch("A","4",true);
    await emit("error","连接断开",disconnected.key);
    await disconnected.done();
    assert.match(await page.textContent(".entry.blocked"),/连接断开/);
    assert.deepEqual(errors,[]);
    console.log("Inbox synthetic checks passed");
}
(async()=>{
    const browser = await chromium.launch({executablePath:process.env.CHROMIUM});
    try {await test(browser)} finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
