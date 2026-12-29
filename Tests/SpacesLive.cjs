// Explicit opt-in. Uses the CLI's own account and may consume model quota.
const {Run,failure} = require("../Sources/DotDesktop/Spaces/core.js");
const {spawn} = require("node:child_process");
const {createInterface} = require("node:readline");
const {mkdtempSync} = require("node:fs");
const {tmpdir} = require("node:os");
const {join} = require("node:path");

if (process.env.SPACES_LIVE !== "1") throw Error("Set SPACES_LIVE=1 to run");
const cwd = require("node:fs").realpathSync(mkdtempSync(join(tmpdir(),"spaces-")));
const task = {log:[]};
function run(prompt) {
    return new Promise((resolve,reject)=>{
        const child = spawn("codex",["app-server"],{cwd,stdio:["pipe","pipe","ignore"]});
        const timer = setTimeout(()=>{child.kill();reject(Error("timeout: "+task.state))},45000);
        child.on("error",reject);
        child.on("close",()=>{
            clearTimeout(timer);
            if (task.state==="done") resolve();
            else reject(Error("incomplete: "+task.state));
        });
        const client = new Run(task,cwd,prompt,msg=>{
            if (!prompt && msg.method==="turn/start") {
                console.log("Verified resume without submitting a new turn");
                child.kill();
                return;
            }
            console.log(">",msg.method || "response");
            child.stdin.write(JSON.stringify(msg)+"\n");
        });
        createInterface({input:child.stdout}).on("line",line=>{
            const msg = JSON.parse(line);
            if (msg.id===4 && msg.result) console.log("auth gate returned");
            if (msg.id===2 && msg.result) console.log("policy",msg.result.sandbox?.type,msg.result.approvalPolicy,msg.result.approvalsReviewer);
            if (msg.method==="turn/started") console.log("turn/started");
            const error = msg.params?.error || msg.params?.turn?.error || msg.error;
            if (error) console.log(failure(error));
            client.receive(msg);
            if (task.requests?.length) { child.kill(); reject(Error("Unexpected approval, disconnected without deciding")); }
            if (!task.requests) { if(task.state==="blocked") console.log(task.log.at(-1)); child.kill(); }
        });
    });
}
run("Reply only SPACES_OK. Do not use tools.").then(()=>run("Repeat your previous answer. Do not use tools."))
    .then(()=>require("node:assert/strict").equal(task.log.filter(x=>x.includes("Codex · SPACES_OK")).length,2))
    .catch(e=>{console.error(e.message);process.exitCode=1; if(task.thread) return run(null).catch(()=>{})});
