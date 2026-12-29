#!/bin/bash
# Opt-in interactive verification, no automatic sends or approvals.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "$(uname -s)" != Darwin ]]; then
    echo "此入口需要 macOS 26 图形会话和 Xcode 26。" >&2
    exit 1
fi
umask 077
root=$(mktemp -d "${TMPDIR:-/tmp}/dot-spaces-check.XXXXXXXX")
project="$root/project"
git init -q "$project"
printf 'before\n' > "$project/Greeting.txt"
git -C "$project" add Greeting.txt
git -C "$project" -c user.name="Spaces Local Test" -c user.email="test@example.invalid" -c commit.gpgsign=false commit -qm "Baseline"
echo "本地验收目录 $root"
echo "仅点击发起任务后才连接真实 Codex，可能消耗额度。核对审批内容，只操作 Greeting.txt。"
echo "首次拒绝，等待本轮结束，在右侧发送：请按原要求重试，仅用 apply_patch 修改 Greeting.txt。"
echo "核对后允许一次，查看本轮 Diff 后确认验收。测试限时 15 分钟，目录保留供检查。"
SPACES_ACCEPTANCE_PROJECT="$project" swift test --jobs 2 --filter ServerTests.testLiveProject
git -C "$project" diff -- Greeting.txt
