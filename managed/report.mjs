import { requireCondition } from "./policy.mjs";

export function checkDates(from = "", to = "") {
  const valid = (value) =>
    !value ||
    (typeof value === "string" &&
      /^\d{4}-\d\d-\d\d$/.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().slice(0, 10) === value);
  requireCondition(
    valid(from) && valid(to) && (!from || !to || from <= to),
    "FILTER_INVALID",
  );
}

// Track a cohort by the UTC date of the request, including all subsequent
// decisions up to the verified ledger head, even if they fall outside the window.
export function pilotReport(from = "", to = "") {
  checkDates(from, to);
  const requests = new Map();
  const waits = [];
  let approvals = 0,
    rejections = 0,
    started = 0,
    clockAnomalies = 0;
  function visit({ action, resource, time, decision }) {
    if (action === "JOB_REQUESTED") {
      const day = time.slice(0, 10);
      if ((!from || day >= from) && (!to || day <= to))
        requests.set(resource, { start: Date.parse(time), stage: "pending" });
      return;
    }
    if (action === "BACKUP_RESTORED") {
      for (const job of requests.values())
        if (["pending", "approved"].includes(job.stage)) job.stage = "expired";
      return;
    }
    const job = requests.get(resource);
    if (!job) return;
    if (action === "REQUEST_REVIEWED") {
      const elapsed = Date.parse(time) - job.start;
      if (Number.isFinite(elapsed) && elapsed >= 0) waits.push(elapsed);
      else clockAnomalies++;
      if (decision === "approved") approvals++;
      else rejections++;
      job.stage = decision;
    } else if (action === "EXECUTION_STARTED") {
      started++;
      job.stage = "running";
    } else if (
      [
        "RESULT_REVIEWED",
        "EXECUTION_FINISHED",
        "JOB_WITHDRAWN",
        "EXECUTION_INTERRUPTED",
        "APPROVAL_EXPIRED",
        "POLICY_INVALIDATED",
        "APPROVAL_REVOKED",
      ].includes(action)
    )
      job.stage = decision;
  }
  function summary(receipt) {
    const outcomes = {
      pending: 0,
      approved: 0,
      running: 0,
      review: 0,
      accepted: 0,
      returned: 0,
      rejected: 0,
      cancelled: 0,
      expired: 0,
      failed: 0,
      interrupted: 0,
    };
    for (const { stage } of requests.values()) {
      requireCondition(Object.hasOwn(outcomes, stage), "REPORT_INVALID", 409);
      outcomes[stage]++;
    }
    waits.sort((a, b) => a - b);
    const middle = Math.floor(waits.length / 2);
    const median = waits.length
      ? (waits[middle] + waits[Math.floor((waits.length - 1) / 2)]) / 2
      : null;
    const reviewed = outcomes.accepted + outcomes.returned;
    return {
      schema: 1,
      from: from || null,
      to: to || null,
      sequence: receipt.sequence,
      hash: receipt.hash,
      requests: requests.size,
      approvals,
      rejections,
      started,
      waitSamples: waits.length,
      medianDecisionMs: median,
      clockAnomalies,
      reviewed,
      acceptancePercent: reviewed
        ? Math.round((1000 * outcomes.accepted) / reviewed) / 10
        : null,
      outcomes,
    };
  }
  return { visit, summary };
}
