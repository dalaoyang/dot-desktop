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
        for (const t of s.tasks) {
            id(t.id);
            if (!Object.hasOwn(phases,t.state) || typeof t.title !== "string" ||
                !Array.isArray(t.log) || !t.log.every(x => typeof x === "string") ||
                (t.thread && typeof t.thread !== "string")) throw Error("任务数据无效");
        }
    }
    return db;
}

function finish(task, state, message) {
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

// One stdio connection per turn. Never infer success from text or process exit.
class Run {
    constructor(task,cwd,prompt,send) {
        Object.assign(this,{task,cwd,prompt,send});
        task.state = "pending";
        task.requests = [];
        task.log.push("你 · " + prompt);
        send({id:1,method:"initialize",params:{clientInfo:{name:"dot_spaces",title:"Dot Spaces",version:"0.1"},capabilities:null}});
    }
    decide(id,allow) {
        const t = this.task;
        const index = t.requests.findIndex(r => r.id === id);
        if (index < 0) return;
        this.send({id,result:{decision:allow ? "accept" : "decline"}});
        t.log.push((allow ? "已允许一次 · " : "已拒绝 · ") + t.requests[index].text);
        this.remove(id);
    }
    remove(id) {
        const t = this.task;
        t.requests = t.requests.filter(r => r.id !== id);
        if (!t.requests.length && t.state === "review") t.state = "active";
    }
    receive({id,method,params:p={},result,error}) {
        const t = this.task;
        if (!t.requests) return;
        if (!method) {
            if (error) return finish(t,"blocked",error.message);
            if (id === 1) {
                this.send({method:"initialized"});
                const params = {cwd:this.cwd, sandbox:"read-only",approvalPolicy:"on-request",approvalsReviewer:"user"};
                if (t.thread) params.threadId = t.thread;
                this.send({id:2,method:t.thread ? "thread/resume" : "thread/start",params});
            } else if (id === 2) {
                if (!result.thread.id || (t.thread && result.thread.id !== t.thread))
                    return finish(t,"blocked","会话标识不一致");
                if (result.sandbox?.type !== "readOnly" || result.approvalPolicy !== "on-request" ||
                    result.approvalsReviewer !== "user")
                    return finish(t,"blocked","Codex 未确认只读和人工审批策略，未发送任务。");
                t.thread = result.thread.id;
                this.send({id:3,method:"turn/start",params:{threadId:t.thread,input:[{type:"text",text:this.prompt}]}});
            } else if (id === 3) {
                this.turn = result.turn.id;
            }
            return;
        }
        if (method === "turn/started" && p.threadId === t.thread && !this.turn) this.turn = p.turn.id;
        const matches = t.thread && p.threadId === t.thread && this.turn &&
            (p.turnId ?? p.turn?.id) === this.turn;
        if (id != null) {
            const command = method === "item/commandExecution/requestApproval" && p.command;
            const file = method === "item/fileChange/requestApproval" && this.changes?.get(p.itemId);
            if (!matches || (!command && !file) || p.grantRoot || p.networkApprovalContext ||
                (p.kind && p.kind !== "command")) {
                this.send({id,error:{code:-32601,message:"Unsupported request"}});
                t.log.push("未授权 · " + method);
                return;
            }
            t.requests.push({id,text:[p.reason,p.cwd,command || file].filter(Boolean).join("\n")});
            t.state = "review";
            return;
        }
        if (method === "serverRequest/resolved" && p.threadId === t.thread) return this.remove(p.requestId);
        if (!matches) return;
        if (method === "turn/started") {
            t.state = "active";
            t.log.push("Codex 已开始执行");
        } else if (method === "item/started" || method === "item/completed") {
            const item = p.item;
            if (item.type === "fileChange") {
                this.changes ??= new Map();
                this.changes.set(item.id,JSON.stringify(item.changes,null,2));
            }
            if (item.type === "agentMessage" && method === "item/completed") t.log.push("Codex · " + item.text);
            else if (item.type === "commandExecution" || item.type === "fileChange")
                t.log.push((item.status || item.type) + " · " + (item.command || item.changes.map(x=>x.path).join(", ")));
        } else if (method === "error") {
            t.log.push((p.willRetry ? "正在重试 · " : "错误 · ") + p.error.message);
        } else if (method === "turn/completed") {
            const ok = p.turn.status === "completed";
            finish(t,ok ? "done":"blocked",ok ? "本轮已完成" : p.turn.error?.message || p.turn.status);
        }
    }
}
if (typeof module !== "undefined") module.exports = {describe,validate,restore,Run};
