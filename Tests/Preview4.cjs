// Entirely offline. Events here never reach a real Codex process.
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const {Run,faults,failure}=require("../Sources/DotDesktop/Spaces/core.js");
const sensitive="private-marker@example.invalid /Users/test/file?private-marker";
const account={requiresOpenaiAuth:true,account:{type:"chatgpt",email:sensitive}};
const policy={cwd:"/project",thread:{id:"thread"},sandbox:{type:"readOnly",networkAccess:false},
    approvalPolicy:"on-request",approvalsReviewer:"user"};
const base={threadId:"thread",turnId:"turn"};
const approval="item/fileChange/requestApproval";
function session() {
    const sent=[],task={log:[]};
    const client=new Run(task,"/project","hello",msg=>sent.push(msg));
    const receive=msg=>client.receive(msg);
    receive({id:1,result:{}});
    assert.deepEqual(sent.at(-1),{id:4,method:"account/read",params:{refreshToken:false}});
    return {task,sent,client,receive};
}
function protocol() {
    for(const [error,category] of [
        [{codexErrorInfo:{responseStreamDisconnected:{httpStatusCode:403}}},"forbidden"],
        [{message:"HTTP 403"},"forbidden"],[{code:401},"login"],[{codexErrorInfo:"unauthorized"},"login"],
        [{codexErrorInfo:"sandboxError"},"permission"],[{codexErrorInfo:"modelNotFound"},"model"],
        [{message:"DNS failed"},"network"],[{code:429},"quota"],[{code:503},"service"],
        [{code:-32601},"protocol"],[{},"other"]
    ]) {
        const raw={...error,message:(error.message || "")+" "+sensitive};
        assert.equal(failure(raw),faults[category]);
        const {task,receive}=session();
        receive({id:4,error:raw});
        assert.equal(task.state,"blocked");
        assert.ok(!JSON.stringify(task).includes("private-marker"));
    }
    const login=session();
    login.receive({id:4,result:{account:null,requiresOpenaiAuth:true}});
    assert.equal(login.task.log.at(-1),faults.login);
    assert.ok(!login.sent.some(x=>x.method==="thread/start"));
    for(const override of [{cwd:"/wrong"},{sandbox:{type:"readOnly",networkAccess:true}},
        {approvalsReviewer:"auto_review"},{approvalPolicy:"never"}]) {
        const {task,sent,receive}=session();
        receive({id:4,result:account});
        receive({id:2,result:{...policy,...override}});
        assert.equal(task.state,"blocked");
        assert.ok(!sent.some(x=>x.method==="turn/start"));
    }
    const {receive,task,client,sent}=session();
    receive({id:4,result:account});
    receive({id:2,result:policy});
    receive({id:3,result:{turn:{id:"turn"}}});
    const changes=[{path:"A",diff:"+draft",kind:{type:"add"}}];
    receive({method:"item/started",params:{...base,item:{id:"a",type:"fileChange",changes}}});
    receive({id:9,method:approval,params:{...base,itemId:"a"}});
    assert.equal(task.state,"review");
    assert.equal(sent.at(-1).method,"turn/start");
    assert.deepEqual(task.rounds[0].files,[]);
    receive({method:"item/fileChange/patchUpdated",params:{...base,itemId:"a",changes:[{path:"A",diff:"+changed"}]}});
    client.decide(9,true);
    assert.equal(task.state,"blocked");
    assert.ok(!sent.some(x=>x.result?.decision));
}
async function test(page) {
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.setDefaultTimeout(4000);
    await page.addInitScript(()=>{
        window.sent=[];
        window.webkit={messageHandlers:{spaces:{postMessage:m=>sent.push(m)}}};
    });
    const emit=(kind,value,key)=>page.evaluate(a=>window.receive(...a),[kind,value,key]);
    const last=op=>page.evaluate(op=>sent.filter(m=>m.op===op).at(-1),op);
    const click=s=>page.click(s);
    const content=s=>page.textContent(s);
    await page.goto(process.env.SPACES_URL || "http://127.0.0.1:8310");
    await emit("load",JSON.stringify({version:1,spaces:[
        {id:"x",demo:false,cwd:"/project",name:"Offline fixture",parts:["list"],tasks:[],docs:[]}
    ]}));
    let key;
    const send=msg=>emit("line",JSON.stringify(msg),key);
    const event=(method,params={},id)=>send({id,method,params:{...base,...params}});
    async function run(form,id) {
        await page.fill(form+" textarea","test");
        await click(form+" .primary");
        key=(await last("start")).key;
        await send({id:1,result:{}});
        await send({id:4,result:account});
        assert.equal(JSON.parse((await last("send")).value).method,id==="turn"?"thread/start":"thread/resume");
        await send({id:2,result:policy});
        await send({id:3,result:{turn:{id}}});
        base.turnId=id;
        await event("turn/started",{turn:{id}});
    }
    await run("#composer","turn");
    await event("turn/plan/updated",{plan:[{status:"inProgress",step:"read project"}]});
    await event("item/agentMessage/delta",{itemId:"m",delta:"partial"});
    await event("item/agentMessage/delta",{itemId:"m",delta:" answer"});
    await page.waitForFunction(()=>document.querySelector("#live").textContent.includes("partial answer"));
    assert.match(await content("#live"),/read project/);
    await event("item/completed",{item:{id:"m",type:"agentMessage",text:"final answer"}});
    assert.doesNotMatch(await content("#live"),/partial/);
    const changes=[{path:"A",kind:{type:"update"},diff:"+proposal"}];
    await event("item/started",{item:{id:"file",type:"fileChange",changes}});
    await event(approval,{itemId:"file"},0);
    assert.match(await content("#actions pre"),/proposal/);
    assert.equal(await page.locator(".diffLink").count(),0);
    await click("#actions button:first-of-type");
    assert.deepEqual(JSON.parse((await last("send")).value),{id:0,result:{decision:"decline"}});
    await event("item/completed",{item:{id:"file",type:"fileChange",changes,status:"declined"}});
    await event("item/started",{item:{id:"file2",type:"fileChange",changes}});
    await event(approval,{itemId:"file2"},1);
    await click("#actions .primary");
    assert.deepEqual(JSON.parse((await last("send")).value),{id:1,result:{decision:"accept"}});
    await event("item/completed",{item:{id:"file2",type:"fileChange",changes,status:"completed"}});
    await click(".diffLink");
    assert.match(await content("#patch pre"),/proposal/);
    await click("#patch .dismiss");
    await event("turn/diff/updated",{diff:"+old"});
    await event("turn/diff/updated",{diff:"--- a/A\n+++ b/A\n+<script>bad()</script>"});
    await event("turn/diff/updated",{turnId:"wrong",diff:"+wrong"});
    await event("turn/completed",{turn:{id:"turn",status:"completed"}});
    await click(".diffLink");
    assert.equal(await content("#patch pre"),"--- a/A\n+++ b/A\n+<script>bad()</script>\n");
    await click("#patch .dismiss");
    await run("#reply","two");
    assert.match(await content("#changes"),/历史/);
    assert.doesNotMatch(await content(".diffLink"),/本轮/);
    await event("error",{willRetry:false,error:{message:"HTTP 403 "+sensitive}});
    assert.match(await content("article"),/访问受限/);
    assert.equal(await page.locator(".task.blocked").count(),1);
    const json=(await last("save")).value;
    assert.ok(!json.includes("private-marker") && !json.includes("partial answer"));
    await page.reload();
    await emit("load",json);
    await click(".task.blocked");
    await click(".diffLink");
    assert.match(await content("#patch pre"),/bad/);
    assert.deepEqual(errors,[]);
}
(async()=>{
    protocol();
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
    try {await test(await browser.newPage());console.log("Preview 4 offline protocol and UI passed")}
    finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
