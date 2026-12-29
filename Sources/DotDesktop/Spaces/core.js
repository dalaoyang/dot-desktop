"use strict";
const phases = {pending:"连接中", active:"进行中", review:"等待审核", done:"已完成", blocked:"阻塞"};
const widgets = {board:"看板", list:"列表", stats:"统计", docs:"文档", sessions:"会话"};
function describe(text) {
    const name = text.split(/[，,。\n]/)[0].replace(/^(请)?(帮我|为我)?(创建|新建|建立|做)?(一个)?/, "")
        .replace(/(工作台|工作空间|空间|space)$/i, "").trim();
    const parts = [];
    if (/看板|进行中|审核|阻塞|研发|board/i.test(text)) parts.push("board");
    if (/列表|清单|list/i.test(text)) parts.push("list");
    if (!parts.length) parts.push("list");
    if (/统计|概览|研发/.test(text)) parts.push("stats");
    if (/文档|资料|研发/.test(text)) parts.push("docs");
    if (/会话|对话|研发/.test(text)) parts.push("sessions");
    return {name:name.slice(0,60), parts};
}
function validate(db) {
    const ids = new Set();
    function id(value) {
        if (typeof value !== "string" || !value || ids.has(value)) throw Error("标识无效");
        ids.add(value);
    }
    if (db.version !== 1 || !Array.isArray(db.spaces)) throw Error("不支持的数据版本");
    for (const s of db.spaces) {
        id(s.id);
        if (typeof s.name !== "string" || !s.name.trim() || s.name.length > 60 ||
            typeof s.demo !== "boolean" || typeof s.cwd !== "string" ||
            (!s.demo && !s.cwd.startsWith("/")) ||
            !Array.isArray(s.parts) || new Set(s.parts).size !== s.parts.length ||
            !s.parts.every(k => Object.hasOwn(widgets,k)) ||
            !s.parts.some(k => k === "list" || k === "board") ||
            !Array.isArray(s.docs) || !s.docs.every(d => typeof d === "string" && d.startsWith("/")) ||
            !Array.isArray(s.tasks)) throw Error("工作台定义无效");
        if ((s.notes != null && (!Array.isArray(s.notes) ||
                !s.notes.every(n=>typeof n.title==="string" && typeof n.body==="string"))) ||
            (s.draft != null && typeof s.draft!=="string")) throw Error("文档或草稿无效");
        for (const t of s.tasks) {
            id(t.id);
            if (t.rounds!=null && (!Array.isArray(t.rounds) || !t.rounds.every(r=>
                typeof r.id==="string" && Number.isSafeInteger(r.at) && Array.isArray(r.files) &&
                (r.commands==null || (Array.isArray(r.commands) && r.commands.every(c=>
                    Number.isInteger(c.index) && typeof t.log?.[c.index]==="string" &&
                    typeof c.status==="string" && (c.exit===null || Number.isInteger(c.exit))))) &&
                r.files.every(f=>typeof f==="string") && (r.diff==null || typeof r.diff==="string"))))
                throw Error("轮次变更无效");
            if ((t.draft != null && typeof t.draft!=="string") ||
                (t.times != null && (!Array.isArray(t.times) || !t.times.every(x=>x===null || Number.isSafeInteger(x)))))
                throw Error("时间线或草稿无效");
            if ((t.handled != null && !["accepted","acknowledged"].includes(t.handled)) ||
                (t.updated != null && (!Number.isSafeInteger(t.updated) || t.updated < 0 || t.updated > 8640000000000000)) ||
                !Object.hasOwn(phases,t.state) || typeof t.title !== "string" ||
                !Array.isArray(t.log) || !t.log.every(x => typeof x === "string") ||
                (t.thread && typeof t.thread !== "string")) throw Error("任务数据无效");
        }
    }
    return db;
}

// The inbox holds references only. One task can have several outstanding requests.
function inbox(db,demo=false) {
    const rows = [];
    let active = 0;
    for (const owner of db.spaces) {
        if (!!owner.demo!==demo) continue;
        for (const task of owner.tasks) {
            if (["active","pending"].includes(task.state)) { active++; continue; }
            if (task.state === "done" && task.handled === "accepted") continue;
            if (task.state === "blocked" && task.handled === "acknowledged") continue;
            rows.push({owner,task});
        }
    }
    rows.sort((a,b)=>(b.task.updated || 0)-(a.task.updated || 0));
    return {active,rows};
}

function finish(task, state, message) {
    delete task.handled;
    task.updated = Date.now();
    task.state = state;
    task.log.push(message);
    delete task.requests;
}
function restore(db) {
    for (const s of validate(db).spaces) {
        if (s.demo) continue;
        for (const t of s.tasks) {
            if (!["done","blocked"].includes(t.state))
                finish(t,"blocked","上次连接中断，结果未知。请核实后再继续。");
        }
    }
    return db;
}

// Never forward provider messages, headers, URLs, stderr or account metadata to the log.
const faults = Object.freeze({
    missing:"未找到 Codex CLI。安装官方 CLI，在终端确认 codex --version，再重开应用。",
    project:"项目目录不可用。检查目录是否存在、是否可读，必要时重新选择可信项目。",
    launch:"CLI 启动失败。检查执行权限、Node 运行环境和 codex app-server --help。",
    closed:"Codex 连接断开，结果未知。检查 CLI 配置和本机可写空间，核实项目后再继续。",
    timeout:"CLI 启动或会话建立超时。检查版本、登录和网络，核实任务后再试。",
    protocol:"App Server 协议不兼容。请检查并更新官方 Codex CLI。",
    login:"Codex CLI 未登录或登录已失效。在终端运行 codex login status，必要时执行 codex login。",
    forbidden:"HTTP 403 · 访问受限。检查组织、模型权限及代理或网络策略。此状态不能确定登录是否失效。",
    permission:"操作受到权限或沙箱限制。检查项目访问权限和组织策略，勿关闭安全保护。",
    model:"模型不可用。检查 CLI 配置的模型名称及账号可用范围。",
    quota:"已限流或达到额度。检查用量和服务限制，稍后再试。",
    network:"网络连接失败。检查网络、代理、DNS 和服务连通性。",
    service:"上游服务暂不可用。稍后重试或检查服务状态。",
    context:"上下文长度已超限。请缩短输入或另建任务。",
    interrupted:"本轮已中断，结果未知。请核对实际变更后再继续。",
    other:"执行失败。请在同一项目检查 CLI 版本、配置和登录状态。"
});
function failure(error) {
    const info=error?.codexErrorInfo ?? error?.data?.codexErrorInfo;
    const key=typeof info==="string" ? info : Object.keys(info || {})[0];
    const text=String(error?.message || "");
    const status=Number(info?.[key]?.httpStatusCode ?? error?.data?.httpStatusCode ??
        error?.httpStatusCode ?? text.match(/\b(401|403|429|5\d\d)\b/)?.[1] ?? error?.code);
    if(status===403) return faults.forbidden;
    if(status===401 || key==="unauthorized" || /not (logged|signed) in|unauthorized|authentication required|login required/i.test(text)) return faults.login;
    if(status===429 || /LimitExceeded|BudgetExceeded/.test(key)) return faults.quota;
    if(key==="contextWindowExceeded") return faults.context;
    if(key==="modelNotFound" || /model.*(not found|unavailable|does not exist|not supported)/i.test(text)) return faults.model;
    if(status>=500 && status<600 || key==="serverOverloaded") return faults.service;
    if(/sandbox|denied|policy|permission|forbidden|not permitted/i.test(key+" "+text)) return faults.permission;
    if(/connection|streamDisconnected|timed? ?out|dns|network|econn|enotfound|tls/i.test(key+" "+text)) return faults.network;
    if([-32601,-32602].includes(error?.code)) return faults.protocol;
    return faults.other;
}

function patchText(changes) {
    if (!Array.isArray(changes) || !changes.length ||
        !changes.every(x=>typeof x.path==="string" && x.path && typeof x.diff==="string")) return "";
    return changes.map(x=>[x.kind?.type || "文件",x.path,x.kind?.move_path].filter(Boolean).join(" · ")+"\n"+x.diff).join("\n\n");
}

// One stdio connection per turn. Never infer success from text or process exit.
class Run {
    constructor(task,cwd,prompt,send) {
        Object.assign(this,{task,cwd,prompt,send});
        this.expected=1;
        this.stream=new Map();
        this.seen = new Set();
        this.responses = new Set();
        this.early = [];
        delete task.latestTurn;
        delete task.handled;
        task.updated = Date.now();
        task.state = "pending";
        task.requests = [];
        task.log.push("你 · " + prompt);
        send({id:1,method:"initialize",params:{clientInfo:{name:"dot_spaces",title:"Dot Spaces",version:"0.1"},capabilities:null}});
    }
    decide(id,allow) {
        const t = this.task;
        if (!t.requests) return;
        const index = t.requests.findIndex(r => r.id === id);
        if (index < 0) return;
        this.send({id,result:{decision:allow ? "accept" : "decline"}});
        t.log.push((allow ? "已允许一次 · " : "已拒绝 · ") + t.requests[index].text);
        this.remove(id);
    }
    remove(id) {
        const t = this.task;
        this.seen.add(id);
        t.requests = t.requests.filter(r => r.id !== id);
        if (!t.requests.length && t.state === "review") t.state = "active";
    }
    response(id,result,error) {
        const t=this.task;
        if(this.responses.has(id)) return;
        if(id!==this.expected) return finish(t,"blocked",faults.protocol);
        this.responses.add(id);
        if(error) return finish(t,"blocked",failure(error));
        if(id===1) {
            this.send({method:"initialized"});
            this.expected=4;
            this.send({id:4,method:"account/read",params:{refreshToken:false}});
        } else if(id===4) {
            if(typeof result?.requiresOpenaiAuth!=="boolean") return finish(t,"blocked",faults.protocol);
            if(result.requiresOpenaiAuth && !result.account) return finish(t,"blocked",faults.login);
            const params={cwd:this.cwd,sandbox:"read-only",approvalPolicy:"on-request",approvalsReviewer:"user"};
            if(t.thread) params.threadId=t.thread;
            this.expected=2;
            this.send({id:2,method:t.thread?"thread/resume":"thread/start",params});
        } else if(id===2) {
            if(!result.thread.id || (t.thread && result.thread.id!==t.thread))
                return finish(t,"blocked","会话标识不一致，未发送任务。");
            if(result.cwd!==this.cwd) return finish(t,"blocked","项目目录不一致，未发送任务。请重新选择可信目录。");
            if(result.sandbox?.type!=="readOnly" || result.sandbox.networkAccess===true ||
                result.approvalPolicy!=="on-request" || result.approvalsReviewer!=="user")
                return finish(t,"blocked","Codex 未确认只读和人工审批策略，未发送任务。");
            t.thread=result.thread.id;
            this.expected=3;
            this.send({id:3,method:"turn/start",params:{threadId:t.thread,input:[{type:"text",text:this.prompt}]}});
        } else if(id===3) {
            this.turn=result.turn.id;
            if(!this.turn) return finish(t,"blocked",faults.protocol);
            this.expected=null;
            t.latestTurn=this.turn;
            this.round={id:this.turn,at:Date.now(),files:[],commands:[]};
            (t.rounds??=[]).push(this.round);
            for(const event of this.early.splice(0)) this.receive(event);
        }
    }

    patch(itemId,changes) {
        this.changes??=new Map();
        const text=patchText(changes);
        if(this.task.requests.some(r=>r.fileId===itemId) && text!==this.changes.get(itemId))
            return finish(this.task,"blocked","审批期间补丁发生变化，已断开。请重新核对变更。");
        this.changes.set(itemId,text);
    }
    receive({id,method,params:p={},result,error}) {
        const t = this.task;
        if (!t.requests) return;
        if (!method) return this.response(id,result,error);
        // Resume can replay notifications. Only the turn/start response binds this run.
        if (!this.turn && this.responses.has(2) && p.threadId === t.thread &&
            (p.turnId || p.turn?.id || method === "serverRequest/resolved")) {
            this.early.push({id,method,params:p});
            return;
        }
        const matches = t.thread && p.threadId === t.thread && this.turn &&
            (p.turnId ?? p.turn?.id) === this.turn &&
            (!p.turn || p.turn.id === this.turn);
        if (id != null) {
            if (this.seen.has(id)) return;
            if (matches) this.seen.add(id);
            const command = method === "item/commandExecution/requestApproval" && p.command;
            const file = method === "item/fileChange/requestApproval" && this.changes?.get(p.itemId);
            if (!matches || (!command && !file) || p.grantRoot || p.networkApprovalContext ||
                (p.kind && p.kind !== "command")) {
                this.send({id,error:{code:-32601,message:"Unsupported request"}});
                if (matches) t.log.push("未授权 · " + method);
                return;
            }
            t.requests.push({id,fileId:file?p.itemId:undefined,text:[p.reason,p.cwd,command || file].filter(Boolean).join("\n")});
            t.state = "review";
            return;
        }
        if (method === "serverRequest/resolved" && p.threadId === t.thread && this.turn &&
            (!p.turnId || p.turnId === this.turn)) {
            if (t.requests.some(request=>request.id===p.requestId)) {
                this.expired = true;
                t.log.push("审批已撤回或过期，未在本地决定");
            }
            return this.remove(p.requestId);
        }
        if (!matches) return;
        if (method === "item/agentMessage/delta") {
            if (typeof p.delta==="string" && !this.items?.has("item/completed"+p.itemId))
                this.stream.set(p.itemId,(this.stream.get(p.itemId)||"")+p.delta);
        } else if (method==="turn/plan/updated") {
            this.plan=p.plan.map(x=>({step:x.step,status:x.status}));
        } else if (method==="turn/diff/updated") {
            if(typeof p.diff!=="string") return finish(t,"blocked",faults.protocol);
            this.round.diff=p.diff;
            this.round.files=[];
        } else if (method==="item/fileChange/patchUpdated") {
            this.patch(p.itemId,p.changes);
        } else if (method === "turn/started") {
            if (t.state !== "pending") return;
            t.state = "active";
            t.log.push("Codex 已开始执行");
        } else if (method === "item/started" || method === "item/completed") {
            const item = p.item;
            this.items ??= new Set();
            if (item.id && this.items.has(method + item.id)) return;
            if (item.id) this.items.add(method + item.id);
            if (item.type === "fileChange") {
                if(method==="item/started") this.patch(item.id,item.changes);
                if(method==="item/completed" && item.status==="completed" && this.round.diff==null) {
                    const text=patchText(item.changes);
                    if(text) this.round.files.push(text);
                }
            }
            if (item.type==="commandExecution" && method==="item/completed" && typeof item.command==="string") {
                this.round.commands.push({index:t.log.length,status:String(item.status || "unknown"),
                    exit:Number.isInteger(item.exitCode)?item.exitCode:null});
            }
            if (item.type === "agentMessage" && method === "item/completed") {
                this.stream.delete(item.id);
                t.log.push("Codex · " + item.text);
            }
            else if (item.type === "commandExecution" || item.type === "fileChange")
                t.log.push((item.status || item.type) + " · " + (item.command || item.changes.map(x=>x.path).join(", ")));
        } else if (method === "error") {
            if (!p.willRetry) return finish(t,"blocked",failure(p.error));
            t.log.push("正在重试 · " + failure(p.error));
        } else if (method === "turn/completed") {
            if ((this.expired || t.requests.length) && p.turn.status === "completed")
                return finish(t,"blocked","审批已失效，执行结果需要核实");
            const ok = p.turn.status === "completed" && !p.turn.error;
            finish(t,ok ? "done":"blocked",ok ? "本轮已完成" : p.turn.status==="interrupted" ? faults.interrupted : failure(p.turn.error));
        }
    }
}
if (typeof module !== "undefined") module.exports = {describe,validate,restore,Run,inbox,failure,faults};
