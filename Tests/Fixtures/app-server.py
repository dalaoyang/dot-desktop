#!/usr/bin/python3
"""Offline test peer. Deliberately understands only the two synthetic prompts."""
import json, os, sys

def receive():
    return json.loads(input())

def send(**packet):
    print(json.dumps(packet), flush=True)

assert sys.argv[1:] == ["app-server"]
assert receive()["method"] == "initialize"
send(id=1, result={})
assert receive()["method"] == "initialized"
assert receive() == dict(id=4, method="account/read", params=dict(refreshToken=False))
send(id=4, result=dict(account=None, requiresOpenaiAuth=False))
req=receive()
p=req["params"]
assert os.path.samefile(p["cwd"],os.getcwd())
assert p["sandbox"] == "read-only" and p["approvalPolicy"] == "on-request" and p["approvalsReviewer"] == "user"
resume=req["method"] == "thread/resume"
assert (resume and p["threadId"]=="fixture") or req["method"]=="thread/start"
send(id=2, result=dict(cwd=p["cwd"],thread=dict(id="fixture"),sandbox=dict(type="readOnly",networkAccess=False),
                       approvalPolicy="on-request",approvalsReviewer="user"))
req=receive()
assert req["method"]=="turn/start" and req["params"]["threadId"]=="fixture"
assert req["params"]["input"][0]["text"] == ("second" if resume else "first")
turn="two" if resume else "one"
params=dict(threadId="fixture",turnId=turn)
send(id=3,result=dict(turn=dict(id=turn)))
send(method="turn/started",params=dict(threadId="fixture",turn=dict(id=turn)))
if not resume:
    send(method="item/agentMessage/delta",params=dict(**params,itemId="answer",delta="fixture stream"))
    send(id=0,method="item/commandExecution/requestApproval",params=dict(**params,itemId="cmd",command="fixture-only"))
    assert receive() == dict(id=0,result=dict(decision="decline"))
    send(method="turn/diff/updated",params=dict(**params,diff="--- a/fixture\n+++ b/fixture\n+fixture-only"))
send(method="item/completed",params=dict(**params,item=dict(type="agentMessage",id="answer",text="fixture "+turn)))
send(method="turn/completed",params=dict(threadId="fixture",turn=dict(id=turn,status="completed")))
sys.stdin.read()
