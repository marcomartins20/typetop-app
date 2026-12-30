const test = require("node:test");
const assert = require("node:assert/strict");
const { restoreStatus } = require("./updates.cjs");
const now = 1000000000;
const current = "0.5.1";
const deadline = now + 80000;
test("a manual upgrade invalidates old results before the first prefs request", () => {
  for (const notice of ["Up to date · 0.4.7", "Up to date · 0.5.0",
    "New version 0.5.1 available", "New version 0.5.0 available · try again later"]) {
    for (const version of [undefined, "0.5.0", current]) {
      const state = { notice, nextCheck: deadline, updateCheckedVersion: version };
      assert.equal(restoreStatus(state, current, now), "Installed version · 0.5.1");
      assert.equal(state.nextCheck, now);
      assert.equal(state.updateCheckedVersion, current);
      assert.equal(restoreStatus(state, current, now + 10), state.notice);
      assert.equal(state.nextCheck, now);
    }
  }
});
test("same-version restarts preserve the daily deadline and real upgrades", () => {
  for (const notice of ["Up to date · 0.5.1", "New version 0.5.10 available", "Update check failed · offline"]) {
    const state = { notice, nextCheck: deadline, updateCheckedVersion: current };
    assert.equal(restoreStatus(state, current, now), notice);
    assert.equal(state.nextCheck, deadline);
  }
  const clean = {};
  assert.equal(restoreStatus(clean, current, now), "");
  assert.equal(clean.nextCheck, undefined);
});
test("update results survive a restart and cancelled installers are not retried immediately", () => {
  for (const [target, expected] of [["0.5.1","Up to date · 0.5.1"],
    ["0.5.2","Update cancelled or incomplete. Check for updates to retry."],
    ["0.5.0","Installed version · 0.5.1"]]) {
    const state = { updateAttempt: target, notice: "Up to date · 0.4.7" };
    assert.equal(restoreStatus(state, current, now), expected);
    delete state.updateAttempt;
    assert.equal(restoreStatus(state, current, now + 1), expected);
    assert.equal(state.nextCheck, now + 86400000);
  }
});
