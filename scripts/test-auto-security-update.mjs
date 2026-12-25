import assert from "node:assert/strict";
import test from "node:test";
import { createUpdatePullRequest, reusableUpdateBranch } from "./auto-security-update.mjs";

const branch = "auto/electron-45.8.2";
test("PR policy denial is actionable and remains a failure", () => {
  const gh = (_args, options) => {
    assert.equal(options.allowFailure, true);
    return { status: 1, stderr: "GraphQL: GitHub Actions is not permitted to create or approve pull requests" };
  };
  assert.throws(() => createUpdatePullRequest(branch, "title", "/tmp/body", gh), /Settings.*Actions.*General.*Workflow permissions/);
  assert.throws(() => createUpdatePullRequest(branch, "title", "/tmp/body", () => ({ status: 1, stderr: "network error" })), /network error/);
  assert.equal(createUpdatePullRequest(branch, "title", "/tmp/body", () => ({ status: 0, stdout: "https://github.com/example/pr/1" })), "https://github.com/example/pr/1");
});

test("only an identical existing update branch with limited files is reused", () => {
  const calls = [];
  const run = (_command, args) => {
    calls.push(args);
    if (args[0] === "ls-remote") return { status: 0 };
    if (args[0] === "fetch") return { status: 0 };
    if (args[0] === "diff" && args[1] === "--name-only") return { status: 0, stdout: "package.json\npackage-lock.json" };
    if (args[0] === "diff" && args[1] === "--quiet") return { status: 0 };
    throw new Error("unexpected git call");
  };
  assert.equal(reusableUpdateBranch(branch, run), true);
  assert.ok(calls.some((args) => args[0] === "fetch"));
  assert.equal(reusableUpdateBranch(branch, () => ({ status: 2 })), false);
  assert.throws(() => reusableUpdateBranch(branch, () => ({ status: 128, stderr: "network" })), /network/);
  const changed = (cmd, args, options) => args[1] === "--quiet" ? { status: 1 } : run(cmd, args, options);
  assert.throws(() => reusableUpdateBranch(branch, changed), /farklı/);
  const foreign = (cmd, args, options) => args[1] === "--name-only" ? { status: 0, stdout: "other.txt" } : run(cmd, args, options);
  assert.throws(() => reusableUpdateBranch(branch, foreign), /beklenmeyen/);
});
