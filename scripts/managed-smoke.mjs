import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { fixture } from "../tests/managed-fixture.mjs";
import { verifyExport } from "../managed/audit.mjs";

const f = await fixture();
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const errors = [];
  const capture = async (page, name) => {
    const dimensions = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      innerWidth,
    ]);
    assert.equal(dimensions[0], dimensions[1], name);
    if (process.argv.includes("--capture"))
      await page.screenshot({
        path: "output/playwright/managed-" + name + ".png",
        fullPage: true,
      });
  };
  const button = (page, name) =>
    page.getByRole("button", { name, exact: true });
  const page = await browser.newPage({
    locale: "zh-CN",
    viewport: { width: 1366, height: 840 },
  });
  page.setDefaultTimeout(5500);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(f.url);
  await capture(page, "sign-in");
  async function signIn(role, locale = "en-US", width = 1366) {
    if (await page.locator("#signout").isVisible()) {
      await page.locator("#signout").click();
      assert.equal(await page.locator("#content").textContent(), "");
      assert.equal(await page.locator("#dialog-title").textContent(), "");
    }
    await page.setViewportSize({ width, height: 840 });
    if (
      (await page.locator("html").getAttribute("lang")) !==
      locale.slice(0, 2).replace("zh", "zh-CN")
    )
      await page.locator("#language").click();
    const { id, key } = f.accounts[role];
    await page.locator("[name=id]").fill(id);
    await page.locator("[name=key]").fill(key);
    await page.locator("#login button").click();
    await page.locator("#shell").waitFor();
    assert.equal(
      await page.evaluate(
        () =>
          Object.keys(localStorage).filter((k) => k !== "cwp-managed-language")
            .length + Object.keys(sessionStorage).length,
      ),
      0,
    );
    return page;
  }
  const op = await signIn("operator", "zh-CN");
  await button(op, "登记项目").click();
  await op.locator("[name=title]").fill("Atlas · 客户交付");
  await op.locator("[name=folder]").fill("example");
  await op.locator("dialog form button").click();
  await button(op, "新建申请").click();
  await op.locator("[name=preset]").selectOption("review");
  await capture(op, "request");
  await button(op, "提交申请").click();
  await op.getByText("发布前检查", { exact: true }).waitFor();
  await capture(op, "requests");
  const reviewer = await signIn("reviewer");
  const openJob = (page) =>
    page
      .locator("button.row")
      .filter({ hasText: "发布前检查" })
      .first()
      .click();
  await openJob(reviewer);
  await reviewer.locator("[name=decision]").selectOption("approve");
  await reviewer
    .locator("[name=reason]")
    .fill("Approved for the release readiness review");
  await capture(reviewer, "approval");
  await button(reviewer, "Record decision").click();
  await reviewer.locator(".pill.approved").waitFor();
  await signIn("operator", "zh-CN");
  await op.locator(".pill.approved").waitFor();
  await openJob(op);
  await button(op, "执行已批准任务").click();
  await op.locator("dialog").waitFor({ state: "hidden" });
  await signIn("reviewer");
  await reviewer.locator(".pill.review").waitFor();
  await openJob(reviewer);
  await reviewer
    .getByText("Synthetic review result", { exact: true })
    .waitFor();
  await reviewer.locator("[name=decision]").selectOption("approve");
  await reviewer.locator("[name=reason]").fill("Evidence checked");
  await button(reviewer, "Record decision").click();
  await reviewer.locator(".pill.accepted").waitFor();
  await button(reviewer, "Audit log").click();
  assert.equal(await button(reviewer, "Export NDJSON").count(), 0);
  const aud = await signIn("auditor", "zh-CN", 390);
  await aud.locator("button.audit-row").first().waitFor();
  await capture(aud, "audit-mobile");
  assert.equal(await aud.locator("[data-view=tasks]").count(), 0);
  await aud.setViewportSize({ width: 1440, height: 900 });
  await aud.locator("[name=search]").fill("REVIEWED");
  await button(aud, "筛选").click();
  await aud.locator("button.audit-row").nth(2).waitFor({ state: "detached" });
  assert.equal(await aud.locator("button.audit-row").count(), 2);
  await capture(aud, "audit");
  await button(aud, "校验记录").click();
  await aud.getByRole("heading", { name: "校验通过" }).waitFor();
  await button(aud, "关闭").click();
  const download = aud.waitForEvent("download");
  await button(aud, "导出 NDJSON").click();
  const file = await (await download).path();
  const digest = await aud.locator("dialog dd").nth(1).textContent();
  await verifyExport(file, digest);
  await button(aud, "关闭").click();
  await button(aud, "执行策略").click();
  await aud.getByText("当前限制").waitFor();
  await capture(aud, "policy");
  await button(aud, "锁定并切换").click();
  await aud.locator("#login").waitFor();
  assert.equal(await aud.locator("#content").textContent(), "");
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      ok: true,
      roles: 3,
      runner: "fixture",
      auditVerified: true,
    }),
  );
} finally {
  await browser?.close();
  await f.close();
}
