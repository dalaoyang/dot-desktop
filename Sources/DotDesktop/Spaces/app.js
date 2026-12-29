"use strict";
const $ = selector => document.querySelector(selector);
const native = window.webkit?.messageHandlers.spaces;
const uid = () => crypto.getRandomValues(new Uint32Array(4)).join("-");
const runs = new Map();
let db, space, current, layout, editing, folder;
function post(op,value="",key="") { native?.postMessage({op,value,key}); }
function el(parent,tag,text,cls="") {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = text;
    parent.append(node);
    return node;
}
function button(parent,text,action,cls="") {
    const b = el(parent,"button",text,cls);
    b.onclick = action;
    return b;
}
function warn(message) {
    $("output").hidden = false;
    $("output").textContent = message;
}
function save() {
    // Outstanding requests belong only to the current pipe, never to a restored session.
    const json = JSON.stringify(validate(db),(key,value)=>key==="requests"?undefined:value);
    if (native) post("save",json);
    else localStorage.setItem("spaces-v1",json);
}
const states = {review:"等待审批",done:"待验收",blocked:"已阻塞",active:"进行中",pending:"连接中",accepted:"已完成",acknowledged:"已知悉"};
const symbols = {review:"◇",done:"◎",blocked:"ⓘ",active:"◷",pending:"◌",accepted:"✓",acknowledged:"○"};
const folded = new Set();
const compact = matchMedia("(max-width:1070px)");
let demoQueue=false;
let owner, visible = [], tab="tasks", lastCount, note, storageTimer;
const stage = t => t.handled || t.state;
const label = s => (s.demo?"示例 · ":"")+s.name;
const sorted = tasks => [...tasks].sort((a,b)=>(b.updated||0)-(a.updated||0));
const rows = () => db.spaces.flatMap(s=>s.tasks.map(t=>({s,t}))).sort((a,b)=>(b.t.updated||0)-(a.t.updated||0));
const time = ms => ms ? new Date(ms).toLocaleString("zh-CN",{month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"}) : "时间未知";
function reason(t) {
    if (t.state==="review") return t.requests?.length?decision(t):t.log.at(-1);
    const last=t.log.at(-1);
    const summary=last==="本轮已完成"?t.log.at(-2):last;
    if(isRaw(summary)) return t.state==="done"?"执行结束 · 请核对结果":"正在执行 · 展开原始记录查看";
    if(summary?.startsWith("Codex · ")) return shortTitle(summary.slice(8).replaceAll("**","")) || "查看回复";
    if(summary?.startsWith("你 · ")) return states[stage(t)];
    return summary || last;
}
function draft(input,target) {
    if (!target) return;
    target.draft = input.value;
    clearTimeout(storageTimer);
    storageTimer=setTimeout(save,250);
}
$("#composer textarea").oninput = e=>draft(e.target,space);
$("#reply textarea").oninput = e=>draft(e.target,current);

function clearDetail() {
    current=owner=null;
    document.body.classList.remove("expanded");
    $("#detail").hidden=true;
}
function select(s,showInbox=false) {
    clearDetail();
    document.body.classList.remove("drawer");
    folded.clear();
    if (db && db.inbox && !showInbox) post("route","spaces");
    db.inbox=showInbox;
    space=s;
    db.selected=s?.id;
    layout=s?.layout==="board" && s.parts.includes("board") ? "board" : s?.parts.includes("list") ? "list":"board";
    tab="tasks";
    $("#filter").value="";
    $("#composer textarea").value=s?.draft || "";
    save();
    render();
}
function inspect(t,s=space) {
    if (t!==current) {
        showPage("progress");
        $("#reply textarea").value=t.draft || "";
        $("#history").scrollTop=0;
    }
    owner=s;
    current=t;
    document.body.classList.remove("drawer");
    render();
}
function openTask(t,s) {
    select(s);
    inspect(t,s);
    $(".row.selected")?.scrollIntoView({block:"nearest"});
}
function showInbox(demo=false) {
    demoQueue=demo;
    $("#scope").value=$("#status").value=$("#period").value="";
    select(space,true);
}
function sidebar() {
    document.body.classList.remove("expanded");
    if(compact.matches) document.body.classList.remove("collapsed");
    document.body.classList.toggle(compact.matches?"drawer":"collapsed");
}
$("#side").onclick=sidebar;
$("#veil").onclick=sidebar;
$("#home").onclick=()=>select(space);
$("#inbox").onclick=()=>showInbox();
$("#examples").onclick=()=>showInbox(!demoQueue);
$("#theme").onclick=()=>{
    document.documentElement.className=document.documentElement.className==="dark"?"light":"dark";
};
$("#local").hidden=!!native;
$("#close").onclick=()=>{clearDetail();render()};
$("#expand").onclick=()=>document.body.classList.toggle("expanded");
$("#source").onclick=()=>openTask(current,owner);
function next() {
    if (!visible.length) return;
    const i=visible.findIndex(x=>x.t===current);
    const {s,t}=visible[(i+1)%visible.length];
    inspect(t,s);
    $(".entry.selected")?.scrollIntoView({block:"nearest"});
}
$("#next").onclick=next;
function splitter(selector,field,css,side) {
    const handle=$(selector);
    function resize(value) {
        db[field]=Math.round(side ? Math.max(184,Math.min(value,300)) :
            Math.max(330,Math.min(value,innerWidth*.48)));
        document.body.style.setProperty(css,db[field]+"px");
    }
    handle.onpointerdown=e=>handle.setPointerCapture(e.pointerId);
    handle.onpointermove=e=>{
        if(handle.hasPointerCapture(e.pointerId)) resize(side?e.clientX:innerWidth-e.clientX);
    };
    handle.onlostpointercapture=save;
    handle.onkeydown=e=>{
        if (["ArrowRight","ArrowLeft"].includes(e.key)) {
            const step=e.key==="ArrowLeft"?-20:20;
            resize($(side?"aside":"#detail").offsetWidth+(side?step:-step));
            save();
        }
    };
    if(Number.isFinite(db[field])) document.body.style.setProperty(css,db[field]+"px");
}
function renderNav(rowsPending) {
    if (lastCount!==rowsPending.length) {
        lastCount=rowsPending.length;
        $("#inbox b").textContent=lastCount;
        post("badge",String(lastCount));
    }
    $("#inbox").classList.toggle("selected",db.inbox);
    $("#home").classList.toggle("selected",!db.inbox);
    $("nav").replaceChildren();
    let examples=false;
    for (const s of [...db.spaces].sort((a,b)=>Number(a.demo)-Number(b.demo))) {
        if(s.demo && !examples) {
            examples=true;
            el($("nav"),"header","合成示例 · 仅本地");
        }
        const b=button($("nav"),"",()=>select(s),space===s && !db.inbox?"selected":"");
        el(b,"b",Array.from(s.name)[0].toUpperCase());
        el(b,"span",label(s),"grow cut");
        const n=rowsPending.filter(x=>x.owner===s).length;
        if(n) el(b,"small",n).title="待处理";
    }
    $("#recent").replaceChildren();
    for(const {t,s} of rows().filter(x=>!x.s.demo && x.s.parts.includes("sessions")).slice(0,5))
        button($("#recent"),"◷  "+displayTitle(t),()=>openTask(t,s)).title=label(s)+" · "+displayTitle(t);
}
function row(root,s,t) {
    const key=stage(t);
    const b=button(root,"",()=>inspect(t,s),"row "+(db.inbox?"entry ":"task ")+key+(current===t?" selected":""));
    b.title=label(s)+" · "+displayTitle(t);
    el(b,"span",symbols[key],"symbol");
    const body=el(b,"span","","grow");
    el(body,"b",displayTitle(t));
    const caption=el(body,"small","");
    if(db.inbox) {
        el(caption,"span",label(s),"origin");
        caption.append(" · ");
    }
    caption.append(reason(t)||"");
    const end=el(b,"span","","end");
    el(end,"span",states[key],"status");
    el(end,"time",time(t.updated));
}
function groups(root,pairs) {
    const board=!db.inbox && layout==="board";
    root.classList.toggle("board",board);
    const sections=db.inbox ? [["review"],["done"],["blocked"]] :
        board ? [["active","pending"],["review"],["done"],["blocked","acknowledged"],["accepted"]] :
        [["review","done","blocked"],["active","pending"],["acknowledged"],["accepted"]];
    visible=[];
    for(const keys of sections) {
        const list=pairs.filter(x=>keys.includes(stage(x.t)));
        if(!list.length) continue;
        visible.push(...list);
        const section=el(root,"section","",board?"column":"");
        const key=keys.join("-");
        const title=keys.length===3?"需要你处理":keys[0]==="acknowledged"?"已知悉的阻塞":states[keys[0]];
        const fold=button(section,(folded.has(key)?"›  ":"⌄  ")+title,()=>{
            if(folded.has(key)) folded.delete(key); else folded.add(key);
            render();
        },"group");
        el(fold,"small",list.length);
        if(!folded.has(key)) for(const {s,t} of list) row(section,s,t);
    }
    if(!visible.length) el(root,"p",pairs.length?"没有匹配的任务":db.inbox && !lastCount?"全部处理完了":"暂无符合条件的任务");
}
function renderInbox(pending,active) {
    $("#examples").hidden=!db.spaces.some(s=>s.demo);
    $("#examples").textContent=demoQueue?"返回工作队列":"示例队列";
    $("#queue h1").textContent=demoQueue?"合成示例":"AI Inbox";
    $("#count").textContent=pending.length;
    $("#running").textContent=active+" 项后台任务";
    const scope=$("#scope"), previous=scope.value;
    scope.replaceChildren(new Option("全部空间",""));
    for(const s of db.spaces) if(!!s.demo===demoQueue) scope.add(new Option(label(s),s.id));
    if(db.spaces.some(s=>s.id===previous && !!s.demo===demoQueue)) scope.value=previous;
    const status=$("#status").value, days=Number($("#period").value);
    const matches=pending.filter(({owner:s,task:t})=>
        (!scope.value || scope.value===s.id) && (!status || status===t.state) &&
        (!days || t.updated>=Date.now()-days*86400000));
    $("#total").textContent=matches.length+" 项";
    $("#items").replaceChildren();
    groups($("#items"),matches.map(({owner:s,task:t})=>({s,t})));
    $("#next").disabled=!visible.some(x=>x.t!==current);
}
for(const id of ["scope","status","period","filter"]) $("#"+id).onchange=()=>{
    clearDetail();folded.clear();render();
};
$("#filter").add(new Option("全部状态",""));
for(const [k,v] of Object.entries(states)) $("#filter").add(new Option(v,k));
for(const key of ["tasks","docs","activity"]) $("#"+key+"Tab").onclick=()=>{
    tab=key;render();
};
function renderSpace() {
    $("#workspace h1").textContent=space.name;
    $("#mode").textContent=space.demo?"合成示例":"Codex";
    const stats=space.parts.includes("stats") ? " · "+space.tasks.length+" 项任务 · "+space.tasks.filter(t=>t.handled==="accepted").length+" 已验收":"";
    $("#path").textContent=(space.demo?"本地模拟 · 不执行命令":space.cwd)+stats;
    $("#policy").textContent=space.demo?"仅本地模拟":"只读 · 按需审批";
    $("#composer textarea").placeholder=space.demo?"模拟一项新任务…":"描述一项新任务，交给 Codex…";
    $("#docsTab").hidden=$("#reference").hidden=!space.parts.includes("docs");
    for(const key of ["tasks","docs","activity"]) $("#"+key+"Tab").classList.toggle("on",key===tab);
    $("#filter").hidden=$("#views").hidden=tab!=="tasks";
    $("#views").replaceChildren();
    for(const key of ["list","board"].filter(k=>space.parts.includes(k)))
        button($("#views"),widgets[key],()=>{space.layout=layout=key;folded.clear();save();render()},layout===key?"on":"");
    const area=$("#tasks");
    area.replaceChildren();
    area.classList.remove("board");
    if(tab==="docs") return documentsView(area,false);
    const tasks=sorted(space.tasks);
    if(tab==="activity") {
        for(const t of tasks) row(area,space,t);
        if(!tasks.length) el(area,"p","暂无活动");
        return;
    }
    const filter=$("#filter").value;
    groups(area,tasks.filter(t=>!filter || stage(t)===filter).map(t=>({s:space,t})));
}
function render(refreshDetail=true) {
    const {active,rows:pending}=inbox(db);
    renderNav(pending);
    $("#empty").hidden=!!space || db.inbox;
    $("#queue").hidden=!db.inbox;
    $("#workspace").hidden=$("#composer").hidden=!space || db.inbox;
    if(db.inbox) {
        const queue=demoQueue?inbox(db,true):{rows:pending,active};
        renderInbox(queue.rows,queue.active);
    }
    else if(space) renderSpace();
    if(current && refreshDetail) detail();
}
$("#new").onclick=()=>$("#composer textarea").focus();
function example() {
    const s = {id:uid(),name:"HERA 研发",cwd:"",demo:true,parts:Object.keys(widgets),docs:[],tasks:[]};
    for (const [state,title,info] of [
        ["active","定位冷启动耗时","正在比对启动日志"],
        ["review","验证离线缓存修复","等待运行单元测试"],
        ["done","整理发布说明","已整理三项修复和升级步骤。"],
        ["blocked","同步接口定义","缺少测试环境地址"]
    ]) {
        const updated=Date.now()-s.tasks.length*60000;
        s.tasks.push({id:uid(),title,state,updated,times:[updated-60000,updated],log:["你 · "+title,"模拟 · "+info]});
    }
    db.spaces.push(s);
    select(s);
}
$("#demo").onclick = $("#sample").onclick = example;
function parts(keys) {
    $("#parts").replaceChildren();
    for (const [k,name] of Object.entries(widgets)) {
        const label = el($("#parts"),"label","");
        const input = el(label,"input","");
        input.type = "checkbox";
        input.value = k;
        input.checked = keys.includes(k);
        label.append(name);
        input.onchange = check;
    }
    check();
}
function check() {
    $("#save").disabled = !$("#name").value.trim() || !(folder || editing?.demo || !native) ||
        !$('#parts input[value="board"]:checked,#parts input[value="list"]:checked');
}
function settings(s) {
    editing = s;
    folder = s?.cwd || "";
    $("#description").hidden = !!s;
    $("#choose").hidden = !!s || !native;
    $("#remove").hidden = !s;
    $("#remove").textContent = "删除空间";
    $("#remove").disabled = !!s?.tasks.some(t=>runs.has(t.id));
    $("#settings h2").textContent = s?"管理空间":"新建工作空间";
    $("#save").textContent = s?"保存":"创建";
    $("#name").value = s?.name || "";
    $("#description textarea").value = "";
    $("#folder").textContent = s?.demo || !native?"合成示例":folder;
    $("#hint").hidden = !!s;
    if (!native) $("#hint").textContent = "浏览器预览只创建合成示例。真实任务请在 macOS 应用内发起。";
    parts(s?.parts || Object.keys(widgets));
    $("#settings").showModal();
}
$("#create").onclick = $("#add").onclick = ()=>settings(null);
$("#edit").onclick = ()=>settings(space);
$("#name").oninput = check;
$("#description textarea").oninput = e=>{
    const d = describe(e.target.value);
    $("#name").value = d.name;
    parts(d.parts);
};
$("#choose").onclick = ()=>{
    post("folder");
};
$("#cancel").onclick = ()=>$("#settings").close();
$("#remove").onclick = e=>{
    if (e.target.textContent==="删除空间") {
        e.target.textContent="确认删除本地记录";
        return;
    }
    db.spaces = db.spaces.filter(s=>s!==editing);
    $("#settings").close();
    select(db.spaces[0]);
};
$("#save").onclick = ()=>{
    const s = editing || {id:uid(),demo:!native,cwd:folder,tasks:[],docs:[]};
    s.name = $("#name").value.trim();
    s.parts = Array.from(document.querySelectorAll("#parts input:checked"),x=>x.value);
    if (!editing) db.spaces.push(s);
    $("#settings").close();
    select(s);
};

function cite(text) {
    const input=$("#composer textarea");
    const value=[input.value,text].filter(Boolean).join("\n\n");
    if(value.length>input.maxLength) return warn("引用过长，请缩短任务或笔记");
    input.value=value;
    draft(input,space);
    $("dialog[open]")?.close();
    input.focus();
}
function editNote(item) {
    note=item;
    $("#notes input").value=note?.title || "";
    $("#notes textarea").value=note?.body || "";
    $("#notes").showModal();
}
function documentsView(root,ref) {
    if(!ref) {
        button(root,"＋ 添加笔记",()=>editNote(null));
        if(native) button(root,"＋ 关联本地文件",()=>post("doc","",space.id));
    }
    for(const item of space.notes || []) {
        button(root,"▤  "+item.title,()=>ref?cite(item.title+"\n"+item.body):editNote(item),"row");
    }
    for(const path of space.docs) {
        button(root,"↗  "+path.split("/").at(-1),()=>ref?cite("文档路径："+path):post("open",path),"row").title=path;
    }
    if(!space.docs.length && !space.notes?.length) el(root,"p","暂无文档，可在文档页添加笔记");
}
$("#reference").onclick=()=>{
    $("#refs div").replaceChildren();
    documentsView($("#refs div"),true);
    $("#refs").showModal();
};
$("#saveNote").onclick=()=>{
    const title=$("#notes input").value.trim(), body=$("#notes textarea").value.trim();
    if(!title || !body) return;
    if(note) Object.assign(note,{title,body});
    else (space.notes??=[]).push({title,body});
    $("#notes").close();
    save();render();
};
$("#cite").onclick=()=>cite($("#notes input").value+"\n"+$("#notes textarea").value);
function results() {
    const root=$("#results"), q=$("#find input").value.trim().toLowerCase();
    root.replaceChildren();
    for(const s of db.spaces) if(s.name.toLowerCase().includes(q))
        button(root,"▦  "+label(s),()=>{$("#find").close();select(s)},"row");
    for(const {s,t} of rows()) {
        if(![s.name,displayTitle(t),...t.log].some(value=>value.toLowerCase().includes(q))) continue;
        button(root,label(s)+" · "+displayTitle(t),()=>{$("#find").close();openTask(t,s)},"row");
    }
    if(!root.childElementCount) el(root,"p","没有匹配的任务");
}
$("#find input").oninput=results;
$("#search").onclick=()=>{
    $("#find input").value="";
    results();
    $("#find").showModal();
    $("#find input").focus();
};
for(const b of document.querySelectorAll(".dismiss")) b.onclick=()=>b.closest("dialog").close();

function transfer() {
    const target=$("#transfer select");
    target.replaceChildren(new Option("选择目标空间",""));
    for(const s of db.spaces) target.add(new Option(label(s),s.id));
    $("#transfer textarea").value="";
    checkTransfer();
    $("#transfer").showModal();
}
function checkTransfer() {
    const s=db.spaces.find(x=>x.id===$("#transfer select").value);
    $("#destination").textContent=!db.spaces.length?"请先创建工作空间":!s?"请选择接收任务的空间":
        s.demo?"合成示例 · 仅在本地模拟":"将发送给本机 Codex · "+s.cwd;
    $("#confirm").textContent=s?.demo?"确认模拟任务":"确认并发送";
    $("#confirm").disabled=!s || !$("#transfer textarea").value.trim();
}
$("#transfer select").onchange=$("#transfer textarea").oninput=checkTransfer;
$("#confirm").onclick=()=>{
    const s=db.spaces.find(x=>x.id===$("#transfer select").value);
    const prompt=$("#transfer textarea").value;
    if(!s || !prompt.trim()) return;
    $("#transfer").close();
    select(s);
    start(s,null,prompt);
};

// Transient tokens stay off disk. WKWebView only redraws the selected stream.
function liveProgress(run) {
    const live=$("#live");
    live.replaceChildren();
    if(!run) return;
    const stages={1:"正在启动 CLI…",4:"正在检查登录状态…",2:"正在核对项目与权限…",3:"等待 Codex 开始本轮…"};
    if(run.expected) el(live,"small",stages[run.expected]);
    for(const part of run.plan || []) {
        const status={pending:"待执行",inProgress:"进行中",completed:"完成"}[part.status] || "计划";
        el(live,"p",status+" · "+part.step);
    }
    for(const text of run.stream.values()) {
        el(live,"strong","Codex 正在回复");
        el(live,"div",text,"delta");
    }
}
function renderChanges(t) {
    if(!$("#files").hidden) changePage(t);
    const root=$("#changes");
    root.replaceChildren();
    if(owner.demo || !t.rounds?.length) return;
    const latest=t.rounds.at(-1);
    if(!t.latestTurn) el(root,"p","此次尚未建立新轮次，以下仅为历史记录。");
    for(const round of [...t.rounds].reverse()) {
        const currentRound=latest===round && round.id===t.latestTurn;
        const text=round.diff ?? round.files.join("\n\n");
        const title=(currentRound?"本轮":"历史")+" · "+time(round.at);
        if(!text) {
            if(currentRound) el(root,"p",title+" · 尚无服务端 Diff，请在项目中核对实际文件。");
            continue;
        }
        const b=button(root,title+" · 查看变更 →",()=>{
            $("#patch h2").textContent=title;
            $("#patch p").textContent=(round.diff!=null?"App Server 汇总 Diff":"已完成文件操作的补丁，按事件顺序显示")+
                "。仅含服务端报告的变更，可能不包含命令直接写入或后续外部修改。";
            const code=$("#patch pre");
            code.replaceChildren();
            for(const line of text.split("\n")) {
                const style=line.startsWith("+")?"plus":line.startsWith("-")?"minus":line.startsWith("@@")?"hunk":"";
                el(code,"span",line+"\n",style);
            }
            $("#patch").showModal();
            code.scrollTop=0;
        },"diffLink");
        b.title="查看此轮最新变更快照";
    }
}

function detail() {
    const t=current;
    $("#detail").hidden=false;
    $("#source").hidden=!db.inbox;
    $("#detail header strong").textContent=label(owner)+"  ›  任务详情";
    $("#detail h2").textContent=displayTitle(t);
    $("#state").replaceChildren();
    el($("#state"),"span",states[stage(t)],"status "+stage(t));
    $("#detail h3 small").textContent=owner.demo?"模拟记录":"本地记录";
    timeline(t);
    if(!$("#report").hidden) report(t);
    $("#decision").textContent=decision(t);
    const actions=$("#actions");
    actions.replaceChildren();
    const run=runs.get(t.id);
    liveProgress(run);
    renderChanges(t);
    $("#reply").hidden=!!run || t.state==="review";
    $("#reply small").textContent=owner.demo?"仅本地模拟":t.thread?"继续原会话":"尚无会话，将新建";
    if(t.state==="review") {
        const request=t.requests?.[0];
        el(actions,"strong",owner.demo?"模拟审批":(request.fileId?"待审批补丁 · 尚未应用":"待审批命令")+" · 允许后可能超出只读沙箱");
        if(!owner.demo) el(actions,"small","项目："+owner.cwd+" · 当前待审 "+t.requests.length+" 项");
        el(actions,"pre",owner.demo?"模拟请求 · swift test":request.text);
        function decide(allow) {
            if(current!==t || t.state!=="review") return;
            if(owner.demo) finish(t,allow?"done":"blocked",allow?"模拟 · 测试通过":"模拟 · 已拒绝");
            else if(run && request===t.requests[0]) run.decide(request.id,allow);
            update(t);
        }
        button(actions,"拒绝",()=>decide(false));
        button(actions,"允许一次",event=>{
            if(event.detail<=1) decide(true);
        },"primary");
    }
    if(t.state==="done" || t.state==="blocked") {
        if(!t.handled) button(actions,t.state==="done"?"确认验收":"已知悉",()=>{
            t.handled=t.state==="done"?"accepted":"acknowledged";
            t.log.push(t.state==="done"?"用户确认验收":"已知悉，仍处于阻塞状态");
            update(t,true);
        },"primary");
        button(actions,t.state==="blocked"?"补充信息":"继续讨论",()=>$("#reply textarea").focus());
        button(actions,"要求修改",()=>{
            const input=$("#reply textarea");
            if(!input.value.startsWith("请修改：")) input.value="请修改："+input.value;
            draft(input,t);
            input.focus();
        });
    }
    if(run) button(actions,"断开连接",()=>{finish(t,"blocked","已断开，执行结果未知");update(t)});
    if(owner.demo && t.state==="active")
        button(actions,"模拟执行完成",()=>{finish(t,"done","模拟 · 已生成示例结果");update(t)});
    if(db.inbox && visible.some(x=>x.t!==t)) button(actions,"下一条 ›",next);
}
function update(t,advance=false) {
    const index=visible.findIndex(x=>x.t===t);
    const following=visible[(index+1)%visible.length];
    t.updated=Date.now();
    t.times??=Array(Math.max(0,t.log.length-1)).fill(null);
    while(t.times.length<t.log.length) t.times.push(t.updated);
    if(runs.has(t.id) && (!t.requests || runs.get(t.id).turn)) clearTimeout(runs.get(t.id).timer);
    if(!t.requests && runs.has(t.id)) {
        post("stop","",runs.get(t.id).key);
        runs.delete(t.id);
    }
    save();render(current===t || db.inbox);
    if(db.inbox && advance && current===t && !visible.some(x=>x.t===t)) {
        if(visible.length) {
            const item=visible.find(x=>x.t===following?.t) || visible[0];
            inspect(item.t,item.s);
        } else { clearDetail();render() }
    }
}
function start(s,existing,prompt) {
    const t=existing || {id:uid(),title:shortTitle(prompt),log:[],times:[]};
    if(runs.has(t.id)) return;
    s.tasks=[t,...s.tasks.filter(x=>x!==t)];
    delete t.handled;
    if(s.demo) {
        t.state="review";
        t.log.push("你 · "+prompt,"模拟 · 等待审批");
    } else {
        const key=uid();
        post("start",s.cwd,key);
        const run=new Run(t,s.cwd,prompt,msg=>post("send",JSON.stringify(msg),key));
        run.key=key;
        runs.set(t.id,run);
        run.timer=setTimeout(()=>{
            if(runs.get(t.id)===run && !run.turn) {
                finish(t,"blocked",faults.timeout);
                update(t);
            }
        },45000);
    }
    update(t,!!existing);
    if(!existing) {
        tab="tasks";folded.clear();$("#filter").value="";
        inspect(t,s);
    }
}
function submit(e) {
    e.preventDefault();
    const input=e.target.querySelector("textarea"), prompt=input.value;
    const reply=e.target.id==="reply";
    const s=reply?owner:space, t=reply?current:null;
    if(!s || !prompt.trim() || prompt.trim()==="请修改：" || (reply && (!t || t.state==="review" || runs.has(t.id)))) return;
    input.value="";
    delete (t || s).draft;
    start(s,t,prompt);
}
$("#composer").onsubmit=$("#reply").onsubmit=submit;
document.onkeydown=e=>{
    if(e.isComposing) return;
    if(e.key==="Enter" && e.target.id!=="name" && !e.shiftKey) {
        if(e.target.form) {e.preventDefault();e.target.form.requestSubmit()}
        if(e.target.matches("#find input")) {e.preventDefault();$("#results button")?.click()}
    }
    if($("dialog[open]")) return;
    if(e.key==="Escape") {
        if(document.body.classList.contains("drawer")) sidebar();
        else $("#close").click();
    }
    if((e.metaKey || e.ctrlKey) && e.key.toLowerCase()==="k") {e.preventDefault();$("#search").click()}
};
function navigate(action) {
    $("dialog[open]")?.close();
    if(action==="inbox") showInbox();
    if(action==="spaces" && db.inbox) select(space);
    if(action==="sidebar") sidebar();
    if(action==="search") $("#search").click();
    if(action==="transfer") { if(db.inbox) select(space); transfer() }
}
window.receive = (kind,value,key)=>{
    if (kind==="navigate") return navigate(value);
    if (kind==="load") {
        try {
            db = value ? restore(JSON.parse(value)) : {version:1,spaces:[]};
            select(db.spaces.find(s=>s.id===db.selected) || db.spaces[0],db.inbox===true);
        } catch (e) { warn("无法载入，已停止写入 · "+e.message); return; }
        splitter("#resizeSide","leftWidth","--left",true);
        splitter("#drag","width","--rail",false);
        $("aside").inert = $("main").inert = false;
        post("ready");
    } else if (kind==="folder") {
        folder = $("#folder").textContent = value;
        check();
    } else if (kind==="doc") {
        const s = db.spaces.find(s=>s.id===key);
        if (s && !s.docs.includes(value)) {s.docs.push(value);save();render();}
    } else if (kind==="error" && !key) warn("本地存储异常 · "+value);
    else {
        const run = Array.from(runs.values()).find(x=>x.key===key);
        if (!run) return;
        const t = run.task;
        const signature=()=>[t.thread,t.state,t.log.length,t.requests?.length,run.expected].join("/");
        const before=signature();
        let method;
        try {
            if (kind==="error") finish(t,"blocked",Object.hasOwn(faults,value)?faults[value]:faults.closed);
            else {
                const msg=JSON.parse(value);
                method=msg.method;
                run.receive(msg);
            }
        } catch { finish(t,"blocked",faults.protocol); }
        if(before!==signature()) {
            update(t);
        } else if(method==="turn/diff/updated") {
            save();
            if(current===t) renderChanges(t);
        } else if(current===t && !run.frame &&
            (method==="item/agentMessage/delta" || method==="turn/plan/updated")) {
            run.frame=requestAnimationFrame(()=>{
                run.frame=null;
                if(current!==t || runs.get(t.id)!==run) return;
                const history=$("#history");
                const follow=history.scrollHeight-history.scrollTop-history.clientHeight<64;
                liveProgress(run);
                if(follow) history.scrollTop=history.scrollHeight;
            });
        }
    }
};
$("aside").inert = $("main").inert = true;
if (native) post("load");
else window.receive("load",localStorage.getItem("spaces-v1"));
