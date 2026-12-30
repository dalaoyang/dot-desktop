"use strict";

// Parse only display metadata. The unmodified server payload remains available for every review.
function splitPatch(text) {
    const files=[];
    let file,oldLine,newLine,body=false;
    const lines=text.split("\n");
    for(let i=0;i<lines.length;i++) {
        const line=lines[i];
        if(!line && i===lines.length-1) break;
        const git=line.match(/^diff --git .+ b\/(.+)$/);
        const operation=line.match(/^(?:add|delete|update|文件) · (.+)$/);
        const pair=!body && line.startsWith("--- ") && lines[i+1]?.startsWith("+++ ");
        if(!file || git || operation || (pair && !file.git)) {
            const path=pair?(lines[i+1]==="+++ /dev/null"?line:lines[i+1]).slice(4).replace(/^[ab]\//,""):null;
            file={name:git?.[1] || operation?.[1] || path || "补丁",git:!!git,lines:[],plus:0,minus:0};
            files.push(file);
            oldLine=newLine=null;
            body=false;
        }
        const hunk=line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
        const row={text:line,kind:"meta",left:"",right:""};
        if(hunk) {
            oldLine=Number(hunk[1]);
            newLine=Number(hunk[3]);
            file.oldEnd=oldLine+Number(hunk[2]??1);
            file.newEnd=newLine+Number(hunk[4]??1);
            body=true;
        } else if(line.startsWith("+") && (body || !line.startsWith("+++ "))) {
            row.kind="plus";
            file.plus++;
            if(body) row.right=newLine++;
        } else if(line.startsWith("-") && (body || !line.startsWith("--- "))) {
            row.kind="minus";
            file.minus++;
            if(body) row.left=oldLine++;
        } else if(body && line.startsWith(" ")) {
            row.kind="context";
            row.left=oldLine++;
            row.right=newLine++;
        }
        if(body && oldLine>=file.oldEnd && newLine>=file.newEnd) body=false;
        file.lines.push(row);
    }
    return files;
}
function drawFile(root,file,split) {
    const grid=el(root,"div","",split?"codeGrid split":"codeGrid");
    function cell(row,side) {
        const box=el(grid,"div","",row?.kind || "blank");
        if(side!=="right") el(box,"i",row?.left ?? "");
        if(side!=="left") el(box,"i",row?.right ?? "");
        el(box,"code",row?.text || "");
    }
    const lines=file.lines;
    for(let i=0;i<lines.length;) {
        const row=lines[i];
        if(!split || row.kind==="meta") {cell(row);i++;continue}
        if(row.kind==="context") {cell(row,"left");cell(row,"right");i++;continue}
        const removed=[],added=[];
        while(lines[i]?.kind==="minus") removed.push(lines[i++]);
        while(lines[i]?.kind==="plus") added.push(lines[i++]);
        for(let j=0;j<Math.max(removed.length,added.length);j++) {
            cell(removed[j],"left");
            cell(added[j],"right");
        }
    }
}
let review;
function reviewIsCurrent() {
    if(!review || current!==review.task) return false;
    if(review.request) return current.requests?.[0]===review.request;
    return review.text===(review.round.diff ?? review.round.files.join("\n\n"));
}
function syncReviewActions() {
    const live=review.request || (review.round===currentRound(current) && current.state==="done");
    if(live) $("#reviewDock").append($("#actions"));
    else $("#dock").append($("#actions"));
    $("#metadata strong").textContent=label(owner)+" · "+states[stage(current)];
}
function openReview(title,text,round,request,index=0) {
    if($("#patch").open || !current || (request && current.requests?.[0]!==request)) return;
    const files=splitPatch(text);
    const inspector=document.body.classList.contains("inspector");
    review={task:current,text,round,request,files,inspector};
    if(inspector) post("route","wideReview");
    $("#patch h2").textContent=displayTitle(current)+"  /  "+title;
    $("#metadata p").textContent=request?"待批提案 · 尚未应用。请核对完整原文。":
        (round.diff!=null?"App Server 汇总 Diff":"已完成的文件操作")+" · 请核对项目实际文件。";
    $("#original").textContent=text+"\n";
    $("#fileLinks").replaceChildren();
    $("#diffRows").replaceChildren();
    for(const file of files) {
        const section=el($("#diffRows"),"details","");
        const summary=el(section,"summary",file.name);
        el(summary,"span"," +"+file.plus,"plus");
        el(summary,"span"," −"+file.minus,"minus");
        file.section=section;
        file.contents=el(section,"div","","fileBody");
        section.open=true;
        button($("#fileLinks"),file.name,()=>{
            section.open=true;
            if(!$("#original").hidden) setFormat("unified");
            section.scrollIntoView({block:"start"});
        });
    }
    syncReviewActions();
    $("#patch").showModal();
    setFormat("unified");
    $("#fileLinks button:nth-child("+(index+1)+")")?.click();
}
function setFormat(format) {
    for(const b of document.querySelectorAll("#diffMode button"))
        b.setAttribute("aria-pressed",String(b.dataset.format===format));
    $("#original").hidden=format!=="raw";
    $("#diffRows").hidden=format==="raw";
    if(format==="raw") return;
    for(const file of review.files) {
        file.contents.replaceChildren();
        drawFile(file.contents,file,format==="split");
    }
}
for(const b of document.querySelectorAll("#diffMode button")) b.onclick=()=>setFormat(b.dataset.format);
document.getElementById("patch").onclose=()=>{
    if($("#patch").open) return;
    $("#dock").append($("#actions"));
    $("#diffRows").replaceChildren();
    $("#original").textContent="";
    if(review?.inspector) post("route","restoreInspector");
    review=null;
};
