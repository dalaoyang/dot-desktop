"use strict";

const segments=new Intl.Segmenter("zh",{granularity:"grapheme"});
function shortTitle(prompt) {
    const first=prompt.trim().split(/\r?\n/,1)[0];
    const title=first.replace(/^(?:#+\s*|[-*]\s+)?(?:(?:任务标题|标题|任务)\s*[:：]\s*)?(?:请帮我|帮我|请你)?\s*/,"")
        .split(/[。！？；]|[.!?]\s/,1)[0].trim() || first;
    let result="", n=0;
    for(const {segment} of segments.segment(title)) {
        if(++n>32) return result.trimEnd()+"…";
        result+=segment;
    }
    return result;
}
function displayTitle(t) {
    const original=t.log[0]?.startsWith("你 · ")?t.log[0].slice(4):"";
    return original && t.title===original.slice(0,64)?shortTitle(original):t.title;
}
function decision(t) {
    if(t.state==="review") return "请核对并决定是否允许"+(t.requests?.[0]?.fileId?"修改文件":"执行命令");
    if(t.state==="done") return t.handled?"你已确认验收":"执行已结束，请核对结果后验收或要求修改。";
    if(t.state==="blocked") return "执行受阻 · "+(t.handled?"已知悉":t.log.at(-1));
    return "暂不需要操作，可在此观察执行进展。";
}
function showPage(id) {
    for(const b of document.querySelectorAll("#pages button")) {
        const selected=b.dataset.page===id;
        b.setAttribute("aria-pressed",String(selected));
        document.getElementById(b.dataset.page).hidden=!selected;
    }
}
for(const b of document.querySelectorAll("#pages button")) b.onclick=()=>{
    showPage(b.dataset.page);
    if(b.dataset.page==="files") changePage(current);
    if(b.dataset.page==="report") report(current);
};

// No HTML parsing, external resources or clickable model-provided destinations.
function inline(parent,line) {
    for(const token of line.split(/(\x60[^\x60]+\x60|\*\*[^*]+\*\*)/g)) {
        if(token.length>2 && /^\x60[^\x60]+\x60$/.test(token)) el(parent,"code",token.slice(1,-1));
        else if(/^\*\*[^*]+\*\*$/.test(token)) el(parent,"strong",token.slice(2,-2));
        else parent.append(token);
    }
}
function highlight(parent,text) {
    if(text.length>32000) {parent.textContent=text;return}
    const tokens=/\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\b(?:let|var|const|class|func|function|async|await|if|else|return|import|def|for|in|true|false|null|nil|\d+)\b/g;
    let start=0;
    for(const m of text.matchAll(tokens)) {
        parent.append(text.slice(start,m.index));
        el(parent,"span",m[0],m[0].startsWith("//")?"comment":/^["']/.test(m[0])?"string":"keyword");
        start=m.index+m[0].length;
    }
    parent.append(text.slice(start));
}
function markdown(root,text) {
    const lines=text.replaceAll("\r\n","\n").split("\n");
    const cells=line=>line.trim().replace(/^\||\|$/g,"").split("|").map(x=>x.trim());
    let list;
    for(let i=0;i<lines.length;i++) {
        const line=lines[i], bullet=line.match(/^\s*([-*]|\d+\.)\s+(.+)/);
        if(bullet) {
            const tag=bullet[1].endsWith(".")?"ol":"ul";
            if(list?.localName!==tag) list=el(root,tag,"");
            inline(el(list,"li",""),bullet[2]);
            continue;
        }
        list=null;
        if(/^\s*\x60{3}/.test(line)) {
            const start=++i;
            while(i<lines.length && !/^\s*\x60{3}\s*$/.test(lines[i])) i++;
            highlight(el(root,"pre",""),lines.slice(start,i).join("\n"));
        } else if(line.includes("|") && lines[i+1]?.includes("|") &&
            cells(lines[i+1]).every(c=>/^:?-{3,}:?$/.test(c))) {
            const table=el(el(root,"div","","tableWrap"),"table","");
            const row=(line,tag)=>{
                const tr=el(table,"tr","");
                for(const cell of cells(line)) inline(el(tr,tag,""),cell);
            };
            row(line,"th");
            i++;
            while(lines[i+1]?.includes("|")) row(lines[++i],"td");
        } else if(line.trim()) {
            const heading=line.match(/^#{1,6}\s+(.+)/);
            inline(el(root,heading?"h4":"p",""),heading?.[1] || line);
        }
    }
}
function disclosure(root,title,text,open=false) {
    const d=el(root,"details","");
    d.open=open;
    el(d,"summary",title);
    el(d,"pre",text);
    return d;
}
function isRaw(line) {
    return /^(inProgress|completed|failed|declined|commandExecution|fileChange|已允许一次|已拒绝|未授权) · /.test(line);
}
let renderedTask, renderedLength;
function timeline(t) {
    const log=$("article");
    if(renderedTask===t && renderedLength===t.log.length) return;
    const opened=renderedTask===t?new Set([...log.querySelectorAll("details[open]")].map(d=>d.dataset.index)):new Set();
    renderedTask=t;
    renderedLength=t.log.length;
    log.replaceChildren();
    let number=0, raw=[];
    function flush() {
        if(!raw.length) return;
        const d=disclosure(log,"原始记录 · "+raw.length+" 条",raw.join("\n\n"));
        d.dataset.index="raw"+number;
        d.open=opened.has(d.dataset.index);
        raw=[];
    }
    t.log.forEach((line,i)=>{
        if(isRaw(line)) {
            raw.push(time(t.times?.[i])+"  "+line);
            if(!/^已(允许一次|拒绝)/.test(line)) return;
            line=line.split(" · ")[0];
        }
        flush();
        const step=el(log,"div","","step");
        el(step,"i",String(++number));
        if(t.times?.[i]) el(step,"time",time(t.times[i]));
        const parts=line.match(/^(你|Codex|模拟|正在重试) · ([\s\S]*)$/);
        el(step,"b",parts?.[1] || line);
        if(parts?.[1]==="Codex") markdown(el(step,"div","","replyBody"),parts[2]);
        else if(parts?.[1]==="你") {
            const d=disclosure(step,i?"查看完整要求":"查看原始要求",parts[2],opened.has(String(i)));
            d.dataset.index=i;
            if(i) el(step,"p",shortTitle(parts[2]));
        } else if(parts) el(step,"p",parts[2]);
    });
    flush();
}
function currentRound(t) {
    const round=t.rounds?.at(-1);
    return round && round.id===t.latestTurn?round:null;
}
function changePage(t) {
    const root=$("#files"), round=currentRound(t);
    root.replaceChildren();
    if(owner.demo) return el(root,"p","合成示例 · 不读写项目文件");
    const proposals=t.requests?.filter(x=>x.fileId) || [];
    el(root,"h3","待批提案 · "+proposals.length);
    for(const p of proposals) disclosure(root,"待审批 · 尚未应用",p.text);
    el(root,"h3","本轮实际变更");
    el(root,"small","仅列出 App Server 报告的 Diff 或已完成的文件操作。请在项目中复核工作区。");
    function snapshot(r,open) {
        const text=r?.diff ?? r?.files.join("\n\n");
        if(!text) return el(root,"p","暂无变更证据");
        const title=(r===round?"本轮":"历史")+" · "+time(r.at);
        el(root,"h4",title+(r.diff!=null?" · 汇总 Diff":" · 已完成文件操作"));
        splitPatch(text).forEach((file,i)=>{
            const b=button(root,file.name,()=>openReview(title,text,r,null,i),"fileButton");
            el(b,"span"," +"+file.plus+" −"+file.minus);
        });
        disclosure(root,"原始记录",text,open && text.length<200);
    }
    snapshot(round,true);
    el(root,"h3","历史变更");
    const history=(t.rounds || []).filter(r=>r!==round && (r.diff ?? r.files.length));
    if(!history.length) el(root,"p","暂无历史变更");
    for(const r of history.reverse()) snapshot(r,false);
}
function report(t) {
    const root=$("#report"), round=currentRound(t);
    root.replaceChildren();
    if(owner.demo) return el(root,"p","合成示例 · 无真实验证证据");
    el(root,"h3","本轮验收 · "+(t.handled==="accepted"?"用户已确认":"用户未验收"));
    el(root,"p",t.state==="done"?"执行结束，不代表测试通过。":"执行状态 · "+states[t.state]);
    const commands=round?.commands || [];
    const lastPrompt=t.log.findLastIndex(line=>line.startsWith("你 · "));
    const reply=t.log.slice(lastPrompt+1).findLast(line=>line.startsWith("Codex · "));
    if(reply) {
        el(root,"h3","Codex 回复");
        markdown(el(root,"div","","replyBody"),reply.slice(8));
    }
    if(round && (round.diff ?? round.files.length)) {
        const text=round.diff ?? round.files.join("\n\n");
        el(root,"h3","变更文件");
        splitPatch(text).forEach((file,i)=>button(root,file.name,()=>openReview("本轮",text,round,null,i),"fileButton"));
    }
    el(root,"h3","验证项目与证据");
    el(root,"small","依据 App Server 命令结束事件。展开核对原命令及其用途。");
    let unknown=0;
    for(const [index,c] of commands.entries()) {
        if(c.status!=="completed" || c.exit!==0) unknown++;
        const record=t.log[c.index];
        const tool=record.match(/\b(?:swift (?:test|build)|xcodebuild|npm (?:run test|test)|cargo (?:test|build)|pytest|git (?:diff|status)|node --test)\b/)?.[0];
        const title=tool?tool+" · 按命令文本识别":"命令 "+(index+1);
        el(root,"h4",title);
        disclosure(root,time(t.times?.[c.index])+" · "+c.status+" · "+(c.exit===null?"无退出码":"退出码 "+c.exit),record);
    }
    el(root,"h3","未验证项");
    if(!commands.length) el(root,"p","本轮没有可核对的命令结束记录。");
    if(unknown) el(root,"p",unknown+" 项命令失败或结果不明确，请核对。");
    el(root,"p","测试范围、实际行为与需求符合度仍需人工复核。命令退出码和模型自述不能证明测试通过。");
}
