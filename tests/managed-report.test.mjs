import test from "node:test";
import assert from "node:assert/strict";
import { pilotReport } from "../managed/report.mjs";

test("pilot statistics count decisions for the selected UTC submission dates, including later reviews", () => {
  const report = pilotReport("2026-12-01", "2026-12-01");
  const add = (resource, action, decision, second = 0) =>
    report.visit({
      resource,
      action,
      decision,
      time: new Date(
        Date.UTC(2026, 11, 1, 23, 59, 50) + second * 1000,
      ).toISOString(),
    });
  for (const id of ["a", "b", "c", "d", "e", "f"])
    add(id, "JOB_REQUESTED", "pending");
  add("outside", "JOB_REQUESTED", "pending", 15);
  add("a", "REQUEST_REVIEWED", "approved", 3);
  add("b", "REQUEST_REVIEWED", "approved", 5);
  add("c", "REQUEST_REVIEWED", "rejected", 11);
  add("d", "REQUEST_REVIEWED", "approved", 17);
  add("e", "REQUEST_REVIEWED", "rejected", -1);
  for (const id of ["a", "b"]) {
    add(id, "EXECUTION_STARTED", "running", 20);
    add(id, "EXECUTION_FINISHED", "review", 60);
  }
  add("a", "RESULT_REVIEWED", "accepted", 75);
  add("b", "RESULT_REVIEWED", "returned", 85);
  add("service", "BACKUP_RESTORED", "keys_revoked", 90);
  const summary = report.summary({ sequence: 99, hash: "sample" });
  assert.equal(summary.requests, 6);
  assert.equal(summary.waitSamples, 4);
  assert.equal(summary.clockAnomalies, 1);
  assert.equal(summary.medianDecisionMs, 8000);
  assert.equal(summary.approvals, 3);
  assert.equal(summary.rejections, 2);
  assert.equal(summary.started, 2);
  assert.equal(summary.outcomes.expired, 2);
  assert.equal(summary.outcomes.returned, 1);
  assert.equal(summary.acceptancePercent, 50);
  assert.equal(
    Object.values(summary.outcomes).reduce((a, b) => a + b),
    summary.requests,
  );
});
test("pilot statistics reject invalid dates and distinguish missing samples from zero", () => {
  for (const args of [
    ["2026-12-31", "2026-12-30"],
    ["2026-02-29"],
    ["2026-13-02"],
    ["", "invalid"],
  ])
    assert.throws(() => pilotReport(...args), /FILTER_INVALID/);
  const empty = pilotReport().summary({ sequence: 1, hash: "sample" });
  assert.equal(empty.requests, 0);
  assert.equal(empty.medianDecisionMs, null);
  assert.equal(empty.acceptancePercent, null);
});
