"use strict";
const $ = selector => document.querySelector(selector);
const native = window.webkit?.messageHandlers.spaces;
const uid = () => crypto.getRandomValues(new Uint32Array(4)).join("-");
const runs = new Map();
const drafts = new Map();
const replies = new Map();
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
    const json = JSON.stringify(validate(db));
    if (native) post("save",json);
    else localStorage.setItem("spaces-v1",json);
}
const labels = {review:"等待审批",done:"待验收",blocked:"阻塞或异常"};
let owner, visible = [], following;
function reason(t) {
    if (t.state==="review") return t.requests?.[0]?.text || t.log.at(-1);
    if (t.state==="blocked") return t.log.at(-1);
    return t.log.at(-1)==="本轮已完成" ? "本轮已完成，请检查结果" : t.log.at(-1);
}
function renderInbox() {
    const {active,rows} = inbox(db);
    $("#inbox b").textContent = rows.length;
    $("#inbox").classList.toggle("selected",!!db.inbox);
    $("#queue").hidden = !db.inbox;
    if (!db.inbox) return;
    $("#running").textContent = active ? active+" 项后台任务" : "暂无后台任务";
    const scope = $("#scope");
    const previous = scope.value;
    scope.replaceChildren(new Option("全部空间",""));
    for (const s of db.spaces) scope.add(new Option((s.demo?"示例 · ":"")+s.name,s.id));
    if (db.spaces.some(s=>s.id===previous)) scope.value = previous;
    const status = $("#status").value, days = Number($("#period").value);
    visible = rows.filter(({owner:s,task:t})=>
        (!scope.value || scope.value===s.id) && (!status || status===t.state) &&
        (!days || t.updated >= Date.now()-days*86400000));
    $("#total").textContent = visible.length+" 项";
    const root = $("#items");
    root.replaceChildren();
    if (!visible.length) el(root,"p",rows.length?"没有符合筛选条件的事项":"全部处理完了");
    for (const {owner:s,task:t} of visible) {
        const row = button(root,"",()=>inspect(t,s),"entry "+t.state);
        const state = el(row,"span","","state");
        el(state,"i","");
        state.append(labels[t.state]);
        const body = el(row,"span","","summary");
        el(body,"strong",t.title);
        el(body,"small",reason(t));
        el(row,"span",(s.demo?"示例 · ":"")+s.name,"origin");
        const date = t.updated ? new Date(t.updated) : null;
        const time = el(row,"time",date ? date.toLocaleString("zh-CN",{month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"}) : "时间未知");
        time.title = date?.toLocaleString() || "旧记录没有时间";
        el(row,"span","›","arrow");
    }
}
$("#inbox").onclick = ()=>{db.inbox=true;save();render()};
for (const id of ["#scope","#status","#period"]) $(id).onchange = renderInbox;
$("#next").onclick = ()=>{
    const next = visible.find(x=>x.task===following && x.task!==current) ||
        visible.find(x=>x.task!==current);
    if (next) inspect(next.task,next.owner);
};
$("#source").onclick = ()=>{select(owner);detail()};

function select(s,showInbox=false) {
    db.inbox = showInbox;
    if (space) drafts.set(space.id,$("#composer input").value);
    space = s;
    db.selected = s?.id;
    layout = s?.parts.includes("board") ? "board":"list";
    $("#composer input").value = drafts.get(s?.id) || "";
    save();
    render();
}
function render() {
    renderInbox();
    $("nav").replaceChildren();
    for (const s of db.spaces) {
        const b = button($("nav"),"",()=>select(s),!db.inbox && space===s?"selected":"");
        el(b,"span",(s.demo?"示例 · ":"")+s.name);
        const count = s.tasks.filter(t=>t.state==="review").length;
        if (count) el(b,"small",count+" 待审");
    }
    $("#empty").hidden = !!space || db.inbox;
    $("#workspace").hidden = $("#composer").hidden = !space || db.inbox;
    if (db.inbox) return;
    if (!space) return;
    $("#workspace h1").textContent = space.name;
    $("#mode").textContent = space.demo?"合成示例 · 不执行":"Codex";
    $("#path").textContent = space.demo?"任务、审批和回复均为模拟数据":space.cwd;
    $("#composer input").placeholder = space.demo?"模拟一项新任务…":"交给 Codex 一项新任务…";
    const tasks = space.tasks;
    const stats = $("#stats");
    stats.replaceChildren();
    stats.hidden = !space.parts.includes("stats");
    for (const [key,name] of Object.entries(phases)) {
        const n = tasks.filter(t=>t.state===key).length;
        if (key !== "pending" || n) el(stats,"span",name+"  "+n);
    }
    $("#views").replaceChildren();
    for (const k of ["board","list"].filter(k=>space.parts.includes(k)))
        button($("#views"),widgets[k],()=>{layout=k;render()},layout===k?"selected":"");
    const area = $("#tasks");
    area.replaceChildren();
    area.className = layout;
    function row(parent,t) {
        const b = button(parent,"",()=>inspect(t),"task "+t.state);
        if (layout==="list") el(b,"i","");
        el(b,"span",t.title);
        el(b,"small",layout==="list" || t.state==="pending" ? phases[t.state] : t.log.at(-1));
    }
    if (layout==="board") {
        const waiting = tasks.filter(t=>t.state==="pending");
        if (waiting.length) {
            const queue = el(area,"div","","queue");
            waiting.forEach(t=>row(queue,t));
        }
        for (const k of ["active","review","done","blocked"]) {
            const group = tasks.filter(t=>t.state===k);
            const column = el(area,"div","","column "+k);
            const head = el(column,"header","");
            el(head,"i","");
            el(head,"strong",phases[k]);
            el(head,"small",group.length);
            group.forEach(t=>row(column,t));
        }
    } else tasks.forEach(t=>row(area,t));
    if (!tasks.length) el(area,"p","从下方发起第一项任务","queue");
    const links = $("#links");
    links.replaceChildren();
    if (space.parts.includes("docs")) {
        const docs = el(links,"section","");
        const head = el(docs,"header","");
        el(head,"strong","文档");
        if (native) button(head,"＋ 添加",()=>post("doc","",space.id));
        space.docs.forEach(path=>button(docs,path.split("/").at(-1),()=>post("open",path)).title=path);
        if (!space.docs.length) el(docs,"p","尚未关联本地文档");
    }
    if (space.parts.includes("sessions")) {
        const sessions = el(links,"section","");
        el(el(sessions,"header",""),"strong","最近会话");
        tasks.slice(0,5).forEach(t=>button(sessions,t.title,()=>inspect(t)));
    }
}

function example() {
    const s = {id:uid(),name:"HERA 研发",cwd:"",demo:true,parts:Object.keys(widgets),docs:[],tasks:[]};
    for (const [state,title,info] of [
        ["active","定位冷启动耗时","正在比对启动日志"],
        ["review","验证离线缓存修复","等待运行单元测试"],
        ["done","整理发布说明","已整理三项修复和升级步骤。"],
        ["blocked","同步接口定义","缺少测试环境地址"]
    ]) s.tasks.push({id:uid(),title,state,updated:Date.now(),log:["你 · "+title,"模拟 · "+info]});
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
    $("textarea").value = "";
    $("#folder").textContent = s?.demo || !native?"合成示例":folder;
    $("#hint").hidden = !!s;
    if (!native) $("#hint").textContent = "浏览器预览只创建合成示例。真实任务请在 macOS 应用内发起。";
    parts(s?.parts || Object.keys(widgets));
    $("#settings").showModal();
}
$("#create").onclick = $("#add").onclick = ()=>settings(null);
$("#edit").onclick = ()=>settings(space);
$("#name").oninput = check;
$("textarea").oninput = e=>{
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

function inspect(t,s=space) {
    if (current) replies.set(current.id,$("#reply input").value);
    owner = s;
    following = visible[(visible.findIndex(x=>x.task===t)+1)%visible.length]?.task;
    current = t;
    $("#reply input").value = replies.get(t.id) || "";
    if (!$("#detail").open) $("#detail").showModal();
    detail();
}
$("#close").onclick = ()=>$("#detail").close();
$("#detail").onclose = ()=>{
    if ($("#detail").open) return;
    if (current) replies.set(current.id,$("#reply input").value);
    current=null;
};
function detail() {
    const t = current;
    if (!t) return;
    $("#next").hidden = $("#source").hidden = !db.inbox;
    $("#next").disabled = !visible.some(x=>x.task!==t);
    $("#detail h3").textContent = t.title;
    const state = t.handled==="accepted"?"已验收":t.handled==="acknowledged"?"阻塞 · 已知悉":labels[t.state] || phases[t.state];
    $("#detail strong").textContent = owner.name+" · "+(owner.demo?"合成示例 · ":"")+state;
    const log = $("article");
    log.replaceChildren();
    t.log.forEach(line=>el(log,"div",line));
    log.scrollTop = log.scrollHeight;
    const actions = $("#actions");
    actions.replaceChildren();
    const run = runs.get(t.id);
    $("#reply").hidden = !!run || t.state==="review";
    if (t.state==="review") {
        const request = t.requests?.[0];
        el(actions,"strong",owner.demo?"模拟审批":"请核对完整请求，允许后可能超出只读沙箱");
        el(actions,"pre",owner.demo?"模拟请求 · swift test":request.text);
        function decide(allow) {
            if (owner.demo) finish(t,allow?"done":"blocked",allow?"模拟 · 测试通过":"模拟 · 已拒绝");
            else run.decide(request.id,allow);
            update(t);
        }
        button(actions,"拒绝",()=>decide(false));
        button(actions,"允许一次",()=>decide(true),"primary");
    }
    if (["done","blocked"].includes(t.state)) {
        if (!t.handled) button(actions,t.state==="done"?"确认验收":"已知悉",()=>{
            t.handled = t.state==="done"?"accepted":"acknowledged";
            update(t);
        },"primary");
        button(actions,"继续讨论",()=>$("#reply input").focus());
        button(actions,"要求修改",()=>{
            const input = $("#reply input");
            if (!input.value.startsWith("请修改：")) input.value = "请修改："+input.value;
            input.focus();
        });
    }
    if (run) button(actions,"断开连接",()=>{finish(t,"blocked","已断开，执行结果未知");update(t)});
}
function update(t) {
    t.updated = Date.now();
    if (!t.requests && runs.has(t.id)) {
        post("stop","",runs.get(t.id).key);
        runs.delete(t.id);
    }
    save();
    render();
    if (current===t) detail();
    else if (current && db.inbox) $("#next").disabled = !visible.some(x=>x.task!==current);
}
function submit(e) {
    e.preventDefault();
    const input = e.target.querySelector("input");
    const prompt = input.value.trim();
    if (!prompt) return;
    const s = e.target.id==="reply" ? owner : space;
    const t = e.target.id==="reply" ? current : {id:uid(),title:prompt,log:[]};
    if (!t || !s || prompt==="请修改：") return;
    if (runs.has(t.id)) return;
    input.value = "";
    s.tasks = [t,...s.tasks.filter(x=>x!==t)];
    delete t.handled;
    if (s.demo) {
        t.state = "review";
        t.log.push("你 · "+prompt,"模拟 · 等待审批");
    } else {
        // A delayed pipe callback must never close a newer turn of the same task.
        const key = uid();
        post("start",s.cwd,key);
        const run = new Run(t,s.cwd,prompt,msg=>post("send",JSON.stringify(msg),key));
        run.key = key;
        runs.set(t.id,run);
    }
    update(t);
}
$("#composer").onsubmit = $("#reply").onsubmit = submit;

window.receive = (kind,value,key)=>{
    if (kind==="load") {
        try {
            db = value ? restore(JSON.parse(value)) : {version:1,spaces:[]};
            select(db.spaces.find(s=>s.id===db.selected) || db.spaces[0],db.inbox===true);
        } catch (e) { warn("无法载入，已停止写入 · "+e.message); return; }
        $("aside").inert = $("main").inert = false;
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
        const before = [t.thread,t.state,t.log.length,t.requests.length].join("/");
        try {
            if (kind==="error") finish(t,"blocked",value);
            else run.receive(JSON.parse(value));
        } catch (e) { finish(t,"blocked","协议错误 · "+e.message); }
        if (before !== [t.thread,t.state,t.log.length,t.requests?.length].join("/")) update(t);
    }
};
$("aside").inert = $("main").inert = true;
if (native) post("load");
else window.receive("load",localStorage.getItem("spaces-v1"));
