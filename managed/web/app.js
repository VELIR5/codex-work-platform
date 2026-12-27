const $ = (id) => document.getElementById(id);
let zh = !navigator.language || navigator.language.startsWith("zh");
try {
  zh = localStorage.getItem("cwp-managed-language")
    ? localStorage.getItem("cwp-managed-language") === "zh"
    : zh;
} catch {}
const tr = (cn, en) => (zh ? cn : en);
const copy = {
  archived: ["已归档", "Archived"],
  ok: ["成功", "OK"],
  created: ["已创建", "Created"],
  requested: ["已申请", "Requested"],
  closed: ["已关闭", "Closed"],
  disabled: ["已停用", "Disabled"],
  skip: ["跳到工作区", "Skip to workspace"],
  independent: [
    "VELIR5 独立开发 · 第三方应用",
    "Independent software by VELIR5",
  ],
  signout: ["锁定并切换", "Lock & switch"],
  welcome: ["受管工作台", "Managed workspace"],
  intro: [
    "在本机登记项目，分开任务执行与审批，保留可核验的操作记录。",
    "Register projects locally, separate approval from execution and keep a verifiable record of decisions.",
  ],
  requestStep: ["提交范围", "Propose"],
  approveStep: ["独立审批", "Approve"],
  reviewStep: ["运行与验收", "Run & review"],
  exportStep: ["审计留存", "Audit"],
  login: ["登录工作台", "Sign in"],
  credentials: [
    "使用管理员分配的本地身份和访问密钥。",
    "Use the local identity and key issued by your administrator.",
  ],
  identity: ["身份标识", "Identity"],
  key: ["访问密钥", "Access key"],
  continue: ["登录", "Sign in"],
  sessionHint: [
    "交接前请锁定页面。闲置 5 分钟会自动锁定。请勿输入 ChatGPT 密码。",
    "Lock before handing over. Auto-lock after 5 minutes of inactivity. Never enter your ChatGPT password.",
  ],
  boundary: [
    "项目记录与审计保存在本机。执行时，提示词和相关文件内容可能发送给 OpenAI。",
    "Project records and audits stay local. Running a task may send prompts and relevant file content to OpenAI.",
  ],
  close: ["关闭", "Close"],
  operator: ["操作员", "Operator"],
  reviewer: ["审批人", "Reviewer"],
  auditor: ["审计员", "Auditor"],
  tasks: ["任务", "Tasks"],
  projects: ["项目", "Projects"],
  audit: ["审计记录", "Audit log"],
  policy: ["执行策略", "Policy"],
  submit: ["提交申请", "Submit request"],
  new: ["新建申请", "New request"],
  newProject: ["登记项目", "Register project"],
  refresh: ["刷新", "Refresh"],
  all: ["全部状态", "All stages"],
  pending: ["待审批", "Pending"],
  approved: ["待执行", "Approved"],
  rejected: ["已拒绝", "Rejected"],
  cancelled: ["已撤回", "Cancelled"],
  expired: ["已失效", "Expired"],
  running: ["运行中", "Running"],
  review: ["待验收", "Review"],
  accepted: ["已验收", "Accepted"],
  returned: ["已退回", "Returned"],
  failed: ["失败", "Failed"],
  interrupted: ["已中断", "Interrupted"],
  "read-only": ["只读", "Read only"],
  "workspace-write": ["允许工作区写入", "Workspace write"],
  project: ["项目", "Project"],
  mode: ["权限", "Access"],
  minutes: ["最长运行时间（分钟）", "Runtime limit (minutes)"],
  model: ["模型", "Model"],
  auto: ["账号默认模型", "Account default"],
  reason: ["决策理由", "Decision reason"],
  prompt: ["任务指令", "Task instructions"],
  approve: ["批准执行", "Approve request"],
  reject: ["拒绝", "Reject"],
  accept: ["验收通过", "Accept result"],
  return: ["退回", "Return result"],
  yes: ["已开启", "Enabled"],
  no: ["已禁用", "Disabled"],
  author: ["申请人", "Requested by"],
  revision: ["版本", "Revision"],
  expires: ["批准有效至", "Valid until"],
  result: ["执行结果", "Result"],
  changed: ["文件变化", "File changes"],
  history: ["决策记录", "Decisions"],
  next: ["下一页", "Next"],
  previous: ["上一页", "Previous"],
  selected: ["已选", "Selected"],
  time: ["时间", "Time"],
  action: ["操作", "Action"],
  actor: ["身份", "Actor"],
  resource: ["对象", "Resource"],
  outcome: ["结果", "Outcome"],
  verify: ["校验记录", "Verify ledger"],
  download: ["导出 NDJSON", "Export NDJSON"],
  hash: ["校验值", "Digest"],
  filter: ["筛选", "Filter"],
};
const t = (k) => (Object.hasOwn(copy, k) ? tr(...copy[k]) : k);
const auditNames = {
  CONTENT_ARCHIVED: "清理任务内容",
  INSTALL: "初始化",
  SESSION_OPENED: "登录",
  SESSION_CLOSED: "退出",
  PRINCIPAL_ADDED: "添加身份",
  KEY_ROTATED: "轮换密钥",
  KEY_REVOKED: "撤销密钥",
  SERVICE_STARTED: "服务启动",
  SERVICE_STOPPED: "服务停止",
  PROJECT_REGISTERED: "登记项目",
  JOB_REQUESTED: "提交申请",
  JOB_READ: "查看详情",
  JOB_WITHDRAWN: "撤回申请",
  REQUEST_REVIEWED: "审批任务",
  RESULT_REVIEWED: "验收结果",
  REQUEST_DENIED: "请求被拒",
  EXECUTION_STARTED: "开始执行",
  EXECUTION_FINISHED: "结束执行",
  STOP_REQUESTED: "请求停止",
  EXECUTION_INTERRUPTED: "执行中断",
  POLICY_APPLIED: "更新策略",
  POLICY_INVALIDATED: "策略变更失效",
  APPROVAL_EXPIRED: "授权过期",
  CLI_CHECKED: "环境检查",
  AUDIT_EXPORTED: "导出审计",
  BACKUP_STARTED: "开始备份",
  BACKUP_VERIFIED: "备份校验",
  BACKUP_RESTORED: "恢复备份",
  SESSION_REPLACED: "会话交接",
  SESSION_EXPIRED: "会话过期",
  APPROVAL_REVOKED: "审批已撤销",
  PATCH_EXPORTED: "导出补丁",
};
const auditLabel = (key) =>
  zh && Object.hasOwn(auditNames, key)
    ? auditNames[key]
    : key.replaceAll("_", " ").toLowerCase();
const errorCopy = {
  INVALID_LOGIN: ["身份标识或密钥不正确。", "Check your identity and key."],
  GIT_REQUIRED: [
    "请安装 Git 并检查受控目录的权限。",
    "Install Git and check access to the managed directory.",
  ],
  RESULT_TRUNCATED: [
    "结果超长，请退回并要求缩小范围。",
    "Result truncated. Return it and request a smaller scope.",
  ],
  PATCH_REQUIRES_MANUAL_REVIEW: [
    "差异包含二进制、敏感内容或非 UTF-8 文本，无法导出。",
    "The change includes binary, sensitive or non-UTF-8 content.",
  ],
  PATCH_UNAVAILABLE: [
    "无法生成完整补丁，请减小修改范围。",
    "A complete patch could not be generated. Reduce the scope.",
  ],
  SIGN_IN_REQUIRED: [
    "会话已结束，请重新登录。",
    "Session ended. Sign in again.",
  ],
  LOGIN_THROTTLED: [
    "尝试过于频繁，请稍后再登录。",
    "Too many attempts. Retry in a minute.",
  ],
  ROLE_DENIED: [
    "当前角色没有这项权限。",
    "This role cannot perform that action.",
  ],
  PROJECT_FOLDER_UNAVAILABLE: [
    "请选择工作区内已存在的普通子目录。",
    "Choose an existing subfolder in the workspace.",
  ],
  PROJECT_FOLDER_INVALID: [
    "请输入工作区内的相对目录，使用 / 分隔。",
    "Enter a relative directory using / between folders.",
  ],
  PROJECT_EXISTS: ["该目录已登记。", "This directory is already registered."],
  WORKSPACE_BINDING_REQUIRED: [
    "管理员尚未绑定企业工作区，仅可演练申请和审批。",
    "Ask your administrator to bind a ChatGPT workspace before running tasks.",
  ],
  APPROVED_INPUT_CHANGED: [
    "工作目录或申请已变化，请核对后重新申请。",
    "The workspace or request changed. Review and submit a new request.",
  ],
  EXECUTION_BUSY: [
    "已有任务正在运行，请等待完成。",
    "Another job is running. Wait for it to finish.",
  ],
  DAILY_LIMIT: [
    "已达到当天运行次数上限，UTC 零点重置。",
    "Daily limit reached. It resets at midnight UTC.",
  ],
  DECISION_STALE: [
    "申请已更新或过期，请重新打开。",
    "The request changed or expired. Reopen it.",
  ],
  START_STALE: [
    "任务状态已变化，请刷新列表。",
    "The job changed. Refresh the list.",
  ],
  SECRET_DETECTED: [
    "内容中可能含有凭证，请移除后重试。",
    "Remove possible credentials before submitting.",
  ],
  SNAPSHOT_LIMIT: [
    "目录超过 15,000 项或 256 MiB，请缩小范围。",
    "Choose a smaller folder (15,000 entries and 256 MiB maximum).",
  ],
  SNAPSHOT_PRIVATE_OR_LINK: [
    "目录中有敏感配置或链接，请使用干净的工作副本。",
    "Private configuration or links detected. Use a clean working copy.",
  ],
  CLI_EXIT_FAILED: [
    "Codex 退出异常，请核对本机授权、工作区与 CLI 配置。",
    "Codex exited unsuccessfully. Check login, workspace and CLI settings.",
  ],
  CHATGPT_LOGIN_REQUIRED: [
    "请先用组织授权的 ChatGPT 账号登录 Codex CLI。",
    "Sign in to Codex with the authorized ChatGPT account.",
  ],
  TIMEOUT: [
    "任务超时，请检查目录并缩小任务范围。",
    "Time limit reached. Inspect the directory and reduce the task scope.",
  ],
  CHECK_WORKSPACE: [
    "服务在执行时中断，请先检查目录和本机进程。",
    "The service stopped during execution. Inspect the directory and local processes.",
  ],
  UNAVAILABLE: [
    "未收到服务响应，请检查连接并在重试前核对任务状态。",
    "No response. Check the connection and task status before retrying.",
  ],
};
const message = (e) =>
  errorCopy[e.message] ? tr(...errorCopy[e.message]) : e.message;
let auth = "",
  context = null,
  view = "",
  epoch = 0,
  stage = "",
  offset = 0,
  auditBefore = [],
  search = "",
  toastTimer,
  refreshTimer,
  expiryTimer;
let sessionCheck;
let dialogEpoch = 0;
const el = (tag, value, cls) => {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (cls) node.className = cls;
  return node;
};
const div = (cls) => el("div", undefined, cls);
const content = $("content");
const actions = $("actions");
const detail = $("detail");
const date = (value) =>
  new Date(value).toLocaleString(zh ? "zh-CN" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
function toast(value) {
  $("toast").textContent = value;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), 5200);
}
function notify(value) {
  const node = $("notice");
  node.hidden = !value;
  node.textContent = value || "";
}
function fail(error) {
  if (error.name === "AbortError") return;
  if ($("dialog").open) $("dialog-message").textContent = message(error);
  else if (auth) notify(message(error));
  else $("login-message").textContent = message(error);
}
function button(label, fn, cls = "secondary") {
  const node = el("button", label, cls);
  node.type = "button";
  node.onclick = async () => {
    node.disabled = true;
    try {
      await fn();
    } catch (e) {
      fail(e);
    } finally {
      node.disabled = false;
    }
  };
  return node;
}
function group(...nodes) {
  const section = div("stack");
  section.append(...nodes);
  return section;
}
function panel(...nodes) {
  const node = group(...nodes);
  node.classList.add("panel");
  return node;
}
function pairList(items) {
  const dl = el("dl");
  for (const [key, value] of items) {
    const cell = el("div");
    cell.append(el("dt", key), el("dd", value ?? "—"));
    dl.append(cell);
  }
  return dl;
}
function field(label, node) {
  const wrapper = el("label");
  wrapper.append(el("span", label), node);
  return wrapper;
}
function input(name, maxLength, kind = "text") {
  const node = el(kind === "multiline" ? "textarea" : "input");
  node.name = name;
  node.required = true;
  node.maxLength = maxLength;
  if (kind !== "multiline") node.type = kind;
  return node;
}
function select(name, values) {
  const node = el("select");
  node.name = name;
  node.required = true;
  values.forEach(([v, label]) => node.add(new Option(label, v)));
  return node;
}
function submit(form, label, fn) {
  const node = el("button", label);
  form.append(node);
  const initial = dialogEpoch;
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (node.disabled) return;
    node.disabled = true;
    $("dialog-message").textContent = "";
    try {
      const result = await fn(Object.fromEntries(new FormData(form)));
      if (initial !== dialogEpoch) return;
      closeDialog();
      toast(result || tr("已更新", "Updated"));
      await render();
    } catch (error) {
      if (initial === dialogEpoch) fail(error);
    } finally {
      node.disabled = false;
    }
  };
}
function closeDialog() {
  dialogEpoch++;
  $("dialog").close();
  detail.replaceChildren();
  $("dialog-message").textContent = "";
}
function modal(title, ...nodes) {
  $("toast").hidden = true;
  dialogEpoch++;
  $("dialog-title").textContent = title;
  $("dialog-message").textContent = "";
  detail.replaceChildren(group(...nodes));
  $("dialog").showModal();
  $("dialog").scrollTop = 0;
}
function clearSession() {
  clearTimeout(idleTimer);
  clearInterval(sessionCheck);
  epoch++;
  auth = "";
  context = null;
  view = "";
  stage = "";
  offset = 0;
  auditBefore = [];
  search = "";
  clearTimeout(expiryTimer);
  clearTimeout(refreshTimer);
  clearTimeout(toastTimer);
  closeDialog();
  content.replaceChildren();
  actions.replaceChildren();
  $("navigation").replaceChildren();
  $("who").textContent = "";
  $("role").textContent = "";
  $("toast").hidden = true;
  $("toast").textContent = "";
  $("shell").hidden = true;
  $("signout").hidden = true;
  $("access").hidden = false;
  for (const id of [
    "title",
    "dialog-title",
    "session",
    "version",
    "eyebrow",
    "updated",
  ])
    $(id).textContent = "";
  $("login").reset();
  $("login-message").textContent = "";
  notify("");
  $("login").elements.id.focus();
}
async function api(path, body, key, download = false) {
  const original = auth;
  let response;
  try {
    response = await fetch("/api/" + path, {
      method: body === undefined ? "GET" : "POST",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(download ? 120000 : 45000),
      headers: {
        ...(auth ? { authorization: "Bearer " + auth } : {}),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(key ? { "idempotency-key": key } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    if (auth !== original) throw new DOMException("Expired", "AbortError");
    throw Error("UNAVAILABLE");
  }
  const payload =
    download && response.ok ? await response.blob() : await response.json();
  if (auth !== original) throw new DOMException("Expired", "AbortError");
  if (!response.ok) {
    if (original && response.status === 401) clearSession();
    throw Error(payload.code || "UNAVAILABLE");
  }
  return download
    ? {
        blob: payload,
        head: response.headers.get("x-audit-head"),
        count: response.headers.get("x-audit-count"),
      }
    : payload;
}
const paths = {
  tasks: "M4 6h3m4 0h9M4 12h3m4 0h9M4 18h3m4 0h9",
  projects: "M3 6h6l2 2h10v11H3z",
  audit: "M12 3l8 3v5q0 6-8 10-8-4-8-10V6z M8 12l3 3 5-6",
  policy: "M4 7h5m4 0h7M4 17h9m4 0h3M9 4v6m7 4v6",
};
function localize() {
  document.documentElement.lang = zh ? "zh-CN" : "en";
  document
    .querySelectorAll("[data-copy]")
    .forEach((n) => (n.textContent = t(n.dataset.copy)));
  $("language").textContent = tr("English", "中文");
  if (!context) return;
  $("role").textContent = t(context.actor.role);
  $("session").textContent =
    tr("会话至 ", "Signed in until ") + date(context.expires);
  $("navigation").replaceChildren();
  const views = {
    operator: ["tasks", "projects", "policy"],
    reviewer: ["tasks", "audit", "policy"],
    auditor: ["audit", "policy"],
  }[context.actor.role];
  for (const name of views) {
    const node = button(t(name), () => navigate(name), "");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", paths[name]);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.8");
    path.setAttribute("stroke-linecap", "round");
    svg.append(path);
    node.prepend(svg);
    node.dataset.view = name;
    $("navigation").append(node);
  }
}
async function navigate(name) {
  if (name !== view) {
    offset = 0;
    stage = "";
    auditBefore = [];
    search = "";
    content.replaceChildren();
  }
  view = name;
  await render();
  $("main").focus();
}
async function render() {
  const current = ++epoch;
  clearTimeout(refreshTimer);
  for (const node of $("navigation").children) {
    if (node.dataset.view === view) node.setAttribute("aria-current", "page");
    else node.removeAttribute("aria-current");
  }
  $("eyebrow").textContent =
    (context.demo
      ? tr("离线演示 · 模拟结果", "OFFLINE DEMO · SIMULATED RESULTS")
      : "MANAGED") +
    " / " +
    copy[view][1].toUpperCase();
  $("title").textContent =
    view === "tasks" && context.actor.role === "reviewer"
      ? tr("审批与验收", "Review queue")
      : t(view);
  notify("");
  const refresh = button(t("refresh"), render);
  actions.replaceChildren(refresh);
  try {
    if (view === "audit") {
      await auditView(current);
      return;
    }
    if (view === "policy") {
      const settings = await api("policy");
      if (current !== epoch) return;
      context = settings;
      policyView();
      return;
    }
    const data = await api(
      "jobs?stage=" + encodeURIComponent(stage) + "&offset=" + offset,
    );
    if (current !== epoch) return;
    if (view === "projects") projectView(data.projects);
    else taskView(data);
  } catch (e) {
    if (current === epoch) fail(e);
    return;
  } finally {
    if (current === epoch && auth && view === "tasks") {
      const tick = () => {
        if (current !== epoch || !auth || view !== "tasks") return;
        if (
          !document.hidden &&
          !$("dialog").open &&
          !content.contains(document.activeElement)
        )
          void render();
        else refreshTimer = setTimeout(tick, 5000);
      };
      refreshTimer = setTimeout(tick, 15000);
    }
  }
  if (current === epoch)
    $("updated").textContent = tr("已刷新 ", "Updated ") + date(Date.now());
}
function empty(title, body, action) {
  const block = div("empty");
  block.append(el("h3", title), el("p", body));
  if (action) block.append(action);
  return block;
}
function addProject() {
  const form = el("form");
  const folder = input("folder", 500);
  folder.placeholder = tr("例如 研发/示例项目", "e.g. engineering/example");
  form.append(
    field(tr("项目名称", "Project name"), input("title", 120)),
    field(tr("工作区内的相对目录", "Folder relative to workspace"), folder),
    el(
      "p",
      tr(
        "先在工作区内准备已获授权的 Git 工作副本。登记仅检查本机文件，跳过 .git，拒绝软链接和敏感配置。",
        "Prepare an authorized Git working copy under the workspace. Registration checks local files, skips .git and rejects links and private configuration.",
      ),
      "info",
    ),
  );
  modal(t("newProject"), form);
  submit(form, t("newProject"), async (data) => {
    const result = await api("projects", data);
    return (
      tr("已登记项目，文件数 ", "Registered project. Files checked · ") +
      result.files
    );
  });
}
function projectView(projects) {
  actions.append(button(t("newProject"), addProject, ""));
  const list = div("panel list");
  if (!projects.length)
    list.append(
      empty(
        tr("还没有登记项目", "No projects yet"),
        tr(
          "登记现有工作副本后即可申请任务。",
          "Register an existing working copy to request a task.",
        ),
      ),
    );
  for (const project of projects) {
    const row = div("row");
    const label = el("div");
    label.append(el("strong", project.title), el("small", project.folder));
    row.append(
      label,
      el("time", date(project.created)),
      button(t("new"), () => propose(projects, project.id)),
    );
    list.append(row);
  }
  content.replaceChildren(list);
}
function propose(projects, project) {
  const policy = context.policy;
  const form = el("form");
  const target = select(
    "project",
    projects.map((p) => [p.id, p.title + " · " + p.folder]),
  );
  if (project) target.value = project;
  const mode = select(
    "mode",
    ["read-only", ...(policy.allowEdits ? ["workspace-write"] : [])].map(
      (v) => [v, t(v)],
    ),
  );
  const model = select(
    "model",
    policy.models.length
      ? policy.models.map((m) => [m, m])
      : [["auto", t("auto")]],
  );
  const minutes = input("minutes", 4, "number");
  minutes.min = 1;
  minutes.max = policy.maxMinutes;
  minutes.value = policy.maxMinutes;
  const prompt = input("prompt", 24000, "multiline");
  const title = input("title", 160);
  const presets = select("preset", [
    ["", tr("自定义任务", "Custom task")],
    ["review", tr("发布前检查", "Release readiness")],
    ["risk", tr("变更影响分析", "Change impact")],
    ["test", tr("测试缺口分析", "Test coverage review")],
  ]);
  presets.required = false;
  presets.onchange = () => {
    const drafts = {
      review: tr(
        "只读检查当前工作副本的发布说明、版本和测试配置。按严重程度列出缺口、文件位置及建议的验证步骤。标明未验证项。",
        "Inspect release notes, versions and test configuration without editing files. Report gaps by severity with file references, verification steps and unverified items.",
      ),
      risk: tr(
        "只读检查当前变更。说明影响的模块、对用户可见的变化、潜在回归和回退建议，给出依据。",
        "Review current changes without editing. Identify affected modules, user-visible behavior, regression risks and rollback options with evidence.",
      ),
      test: tr(
        "只读检查测试与实现，列出关键流程、已覆盖行为、缺失场景及预期结果。不要执行外部请求。",
        "Compare tests with implementation without editing or making external requests. List critical flows, existing coverage, missing cases and expected outcomes.",
      ),
    };
    if (!drafts[presets.value]) return;
    if (
      prompt.value &&
      !confirm(tr("替换当前指令？", "Replace the current instructions?"))
    )
      return;
    prompt.value = drafts[presets.value];
    title.value = presets.selectedOptions[0].textContent;
    mode.value = "read-only";
  };
  const pair = div("split");
  pair.append(
    field(t("project"), target),
    field(tr("任务模板", "Template"), presets),
  );
  const controls = div("split");
  controls.append(field(t("mode"), mode), field(t("model"), model));
  const caution = el("p", t("boundary"), "info");
  mode.onchange = () => {
    caution.className = mode.value === "read-only" ? "info" : "warn";
    caution.textContent =
      t("boundary") +
      (mode.value === "read-only"
        ? ""
        : tr(
            " 编辑在临时副本中执行。验收通过后才可导出补丁。",
            " Edits run in a scratch copy. Patch export requires acceptance.",
          ));
  };
  form.append(
    pair,
    field(tr("任务名称", "Task title"), title),
    field(t("prompt"), prompt),
    controls,
    field(t("minutes"), minutes),
    caution,
  );
  modal(t("new"), form);
  let key = crypto.randomUUID();
  form.oninput = () => {
    key = crypto.randomUUID();
  };
  submit(form, t("submit"), async (data) => {
    delete data.preset;
    await api("jobs", { ...data, minutes: Number(data.minutes) }, key);
    stage = "";
    offset = 0;
    return tr(
      "已提交，等待独立审批。",
      "Request submitted for independent review.",
    );
  });
}
function taskView({ jobs, projects, total, counts }) {
  const operator = context.actor.role === "operator";
  if (operator) {
    if (!projects.length)
      actions.append(button(t("newProject"), addProject, ""));
    else actions.append(button(t("new"), () => propose(projects), ""));
    if (!context.bound) notify(message(Error("WORKSPACE_BINDING_REQUIRED")));
  }
  const metrics = div("metrics");
  for (const key of ["pending", "approved", "running", "review"]) {
    const box = div("metric");
    box.append(el("span", t(key)), el("b", counts[key] || 0));
    metrics.append(box);
  }
  const list = div("panel list"),
    toolbar = div("toolbar");
  const filter = select(
    "stage",
    [
      "all",
      "pending",
      "approved",
      "running",
      "review",
      "accepted",
      "returned",
      "rejected",
      "expired",
      "cancelled",
      "failed",
      "interrupted",
    ].map((k) => [k === "all" ? "" : k, t(k)]),
  );
  filter.setAttribute("aria-label", tr("筛选状态", "Filter by stage"));
  filter.required = false;
  filter.value = stage;
  filter.onchange = () => {
    stage = filter.value;
    offset = 0;
    void render();
  };
  toolbar.append(el("h3", tr("任务记录", "Requests") + " · " + total), filter);
  list.append(toolbar);
  for (const job of jobs) {
    const row = button("", () => openJob(job.id, projects), "row");
    const body = el("div");
    body.append(
      el("strong", job.title),
      el(
        "small",
        [
          projects.find((p) => p.id === job.project)?.title,
          t(job.mode),
          job.author,
        ].join("  ·  "),
      ),
    );
    row.append(
      body,
      el("time", date(job.updated)),
      el("span", t(job.stage), "pill " + job.stage),
    );
    list.append(row);
  }
  if (!jobs.length)
    list.append(
      empty(
        stage
          ? tr("当前筛选没有结果", "No matching requests")
          : tr("暂无任务", "No requests yet"),
        stage
          ? tr("可切换为全部状态。", "Try all stages.")
          : operator
            ? projects.length
              ? tr(
                  "从模板起草任务，审批通过后再执行。",
                  "Use a template to prepare your first request.",
                )
              : tr(
                  "登记工作区内的项目，提交第一份申请。",
                  "Register a project in the workspace to create your first request.",
                )
            : tr(
                "操作员提交申请后会在这里显示。",
                "Requests from the operator will appear here.",
              ),
      ),
    );
  if (total > 30 || offset) {
    const pager = div("pager");
    const prev = button(t("previous"), () => {
      offset -= 30;
      return render();
    });
    prev.disabled = !offset;
    const next = button(t("next"), () => {
      offset += 30;
      return render();
    });
    next.disabled = offset + 30 >= total;
    pager.append(
      prev,
      el("span", offset + 1 + "–" + (offset + jobs.length) + " / " + total),
      next,
    );
    list.append(pager);
  }
  content.replaceChildren(metrics, list);
}
async function openJob(id, projects) {
  const path = "jobs/" + id;
  const { job } = await api(path);
  if (job.request.removed) {
    modal(
      tr("内容已按保留策略清理", "Content removed by retention policy"),
      pairList([
        ["ID", job.id],
        [t("outcome"), t(job.stage)],
        [t("author"), job.author],
        [tr("申请摘要", "Request digest"), job.fingerprint],
        [tr("结果摘要", "Result digest"), job.resultHash],
      ]),
    );
    return;
  }
  const { input, tree, files } = job.request;
  const project = projects.find((p) => p.id === job.project);
  const data = pairList([
    [t("project"), project?.title + " / " + project?.folder],
    [t("author"), job.author],
    [t("mode"), t(input.mode)],
    [t("model"), input.model === "auto" ? t("auto") : input.model],
    [t("minutes"), input.minutes],
    [t("expires"), job.expires ? date(job.expires) : "—"],
  ]);
  const block = group(
    el("span", t(job.stage), "pill " + job.stage),
    data,
    el("h3", t("prompt")),
    el("pre", input.prompt),
  );
  const hashes = el("details");
  hashes.append(
    el("summary", tr("申请与快照校验值", "Request and snapshot digests")),
    pairList([
      ["ID", id],
      [t("revision"), job.revision],
      [tr("申请", "Request"), job.fingerprint],
      [tr("文件", "Files") + " · " + files, tree],
      [t("policy"), job.policy],
    ]),
  );
  block.append(hashes);
  if (job.error) block.append(el("p", message(Error(job.error)), "warn"));
  if (job.output) {
    const changes = job.output.changes;
    if (job.output.answer)
      block.append(el("h3", t("result")), el("pre", job.output.answer));
    if (job.output.truncated)
      block.append(
        el(
          "p",
          tr(
            "回答超过 32,000 字符，已截断。请在验收前补充核对。",
            "Answer truncated at 32,000 characters. Check evidence before acceptance.",
          ),
          "warn",
        ),
      );
    if (job.usage)
      block.append(
        el(
          "p",
          tr("输入 / 输出词元 ", "Input / output tokens ") +
            job.usage.input +
            " / " +
            job.usage.output,
        ),
      );
    if (changes) {
      block.append(el("h3", t("changed") + " · " + changes.total));
      if (changes.total)
        block.append(
          el(
            "pre",
            changes.files
              .map((f) => f.kind + "  " + f.file + "  " + (f.sha256 || ""))
              .join("\n"),
          ),
        );
      if (changes.total > changes.files.length)
        block.append(
          el(
            "p",
            tr(
              "仅显示前 100 项，验收前请检查本机文件。",
              "First 100 only. Check the local files before acceptance.",
            ),
            "warn",
          ),
        );
      block.append(
        el(
          "small",
          tr(
            "差异来自临时副本，原始目录未自动合入。",
            "Changes in the scratch copy. No automatic merge.",
          ),
        ),
      );
    }
    if (job.output.patch)
      block.append(
        el("h3", tr("待复核的差异", "Review changes")),
        el("pre", job.output.patch),
      );
    if (
      job.stage === "accepted" &&
      job.output.hasPatch &&
      context.actor.id === job.author
    ) {
      block.append(
        button(
          tr("导出已验收补丁", "Download accepted patch"),
          async () => {
            const { blob } = await api(path + "/patch", undefined, null, true);
            const link = el("a");
            link.href = URL.createObjectURL(blob);
            link.download = job.id + ".patch";
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 15000);
          },
          "",
        ),
      );
    }
    block.append(el("code", "SHA-256 · " + job.resultHash));
  }
  if (job.decisions.length) {
    block.append(el("h3", t("history")));
    for (const d of job.decisions) {
      const label =
        d.step === "pending"
          ? d.decision === "approve"
            ? t("approve")
            : t("reject")
          : d.decision === "approve"
            ? t("accept")
            : t("return");
      block.append(
        group(
          el("strong", d.reviewer + " · " + label + " · " + date(d.decided)),
          el("p", d.reason),
        ),
      );
    }
  }
  if (
    context.actor.role === "reviewer" &&
    ["pending", "review"].includes(job.stage)
  ) {
    const form = el("form");
    const first = job.stage === "pending";
    const decision = select("decision", [
      ["", tr("请选择", "Select an outcome")],
      ["approve", first ? t("approve") : t("accept")],
      ["reject", first ? t("reject") : t("return")],
    ]);
    form.append(
      el(
        "p",
        first
          ? tr(
              "批准后仅申请人可以执行一次。请检查指令和授权范围。",
              "Only the requester can start this once. Check instructions and access.",
            )
          : tr(
              "请核对结果和差异。验收允许导出补丁，工作台不会自动合入。",
              "Check the result and diff. Acceptance allows export without applying changes.",
            ),
        "info",
      ),
      field(tr("决策", "Decision"), decision),
      field(t("reason"), inputField()),
    );
    block.append(form);
    modal(input.title, block);
    submit(form, tr("记录决策", "Record decision"), async (values) => {
      await api(path + "/decision", { ...values, revision: job.revision });
      return tr("决策已记录", "Decision recorded");
    });
    return;
  }
  if (context.actor.id === job.author) {
    const controls = div("tools");
    if (job.stage === "approved") {
      const start = button(
        tr("执行已批准任务", "Run approved task"),
        async () => {
          await api(path + "/start", { revision: job.revision });
          closeDialog();
          toast(tr("已发起执行", "Started"));
          await render();
        },
        "",
      );
      start.disabled = !context.bound;
      controls.append(start);
      block.append(
        el(
          "p",
          context.bound
            ? t("boundary")
            : message(Error("WORKSPACE_BINDING_REQUIRED")),
          "warn",
        ),
      );
    }
    if (["pending", "approved", "running"].includes(job.stage))
      controls.append(
        button(
          job.stage === "running"
            ? tr("停止执行", "Stop task")
            : tr("撤回申请", "Withdraw"),
          async () => {
            if (
              !confirm(
                tr(
                  "确定撤回或停止任务？已写入的文件会保留。",
                  "Withdraw or stop? Existing changes will remain.",
                ),
              )
            )
              return;
            await api(path + "/cancel", { revision: job.revision });
            closeDialog();
            await render();
          },
          "danger",
        ),
      );
    block.append(controls);
  }
  modal(input.title, block);
}
function inputField() {
  return input("reason", 1000, "multiline");
}
function policyView() {
  const { policy, bound, today } = context;
  const block = panel(
    el("h2", tr("当前限制", "In force")),
    pairList([
      [
        tr("企业工作区", "ChatGPT workspace"),
        context.demo
          ? tr("演示环境，无模型访问", "Demo without model access")
          : bound
            ? tr(
                "已指定，执行时由 Codex 校验",
                "Configured, checked by Codex at execution",
              )
            : tr("未绑定，禁止执行", "Unbound, execution blocked"),
      ],
      [
        t("mode"),
        policy.allowEdits
          ? tr("只读或工作区写入", "Read or workspace write")
          : t("read-only"),
      ],
      [t("model"), policy.models.join(", ") || t("auto")],
      [
        tr("今日执行次数（UTC）", "Daily starts (UTC)"),
        today + " / " + policy.dailyRuns,
      ],
      [t("minutes"), policy.maxMinutes],
      [
        tr("审批时限（分钟）", "Decision window (minutes)"),
        policy.approvalMinutes,
      ],
      [tr("网页搜索", "Web search"), t("no")],
      [tr("会话时长（分钟）", "Session (minutes)"), policy.sessionMinutes],
      [tr("实例编号", "Instance"), context.instance],
      [tr("策略摘要", "Policy digest"), policy.hash],
    ]),
    el(
      "p",
      tr(
        "每次任务需独立审批，执行后另行验收。管理员在服务停止后可更新策略。若要求严格限制文件读取和网络出口，请结合操作系统隔离和企业网络策略。",
        "Every request needs independent approval and result review. Administrators change policy offline. Use OS isolation and enterprise network controls for file-read and egress restrictions.",
      ),
      "info",
    ),
  );
  if (context.actor.role === "operator" && !context.demo) {
    const status = el(
      "p",
      tr(
        "检查登录和命令行功能，不提交模型任务。",
        "Checks login and CLI support without submitting a model task.",
      ),
    );
    block.append(
      button(tr("检查 Codex 环境", "Check Codex environment"), async () => {
        status.textContent = tr("检查中…", "Checking…");
        try {
          const result = await api("check", {});
          status.textContent =
            "Codex " +
            result.version +
            " · " +
            tr(
              "已登录 ChatGPT，执行时校验工作区。",
              "Signed in with ChatGPT. Workspace validation happens on execution.",
            );
        } catch (error) {
          status.textContent = message(error);
        }
      }),
      status,
    );
  }
  content.replaceChildren(block);
}
async function downloadLedger() {
  const { blob, head, count } = await api(
    "audit/export",
    undefined,
    null,
    true,
  );
  const digest = await crypto.subtle.digest(
    "SHA-256",
    await blob.arrayBuffer(),
  );
  if (context?.actor.role !== "auditor") return;
  const fileHash = Array.from(new Uint8Array(digest), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
  const link = el("a");
  link.href = URL.createObjectURL(blob);
  link.download = "audit-" + context.instance + "-" + count + ".ndjson";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 15000);
  modal(
    tr("导出回执", "Export receipt"),
    el(
      "p",
      tr(
        "请将末条摘要另外保存在受控位置，用于离线校验记录。导出包含全部记录，不受筛选影响。",
        "Store the final record digest separately for offline verification. Exports include the entire ledger regardless of filters.",
      ),
      "info",
    ),
    pairList([
      [tr("记录数", "Entries"), count],
      [tr("末条摘要", "Last record digest"), head],
      [tr("文件 SHA-256", "File SHA-256"), fileHash],
    ]),
    el(
      "pre",
      "node --experimental-sqlite managed/cli.mjs verify-audit --file " +
        link.download +
        " --sha256 " +
        head,
    ),
  );
}
async function auditView(current) {
  const before = auditBefore.at(-1) || "";
  const data = await api(
    "audit?before=" + before + "&filter=" + encodeURIComponent(search),
  );
  if (current !== epoch) return;
  actions.append(
    button(t("verify"), async () => {
      const { receipt } = await api("audit/verify", {});
      modal(
        tr("校验通过", "Ledger verified"),
        el(
          "p",
          tr(
            "当前记录按序连接。请与独立留存的回执核对。",
            "The current chain is consistent. Compare it with your external receipt.",
          ),
          "info",
        ),
        pairList([
          [tr("记录数", "Entries"), receipt.sequence],
          [t("hash"), receipt.hash],
        ]),
      );
    }),
  );
  if (context.actor.role === "auditor")
    actions.append(button(t("download"), downloadLedger, ""));
  const list = div("panel list");
  const toolbar = el("form", undefined, "toolbar");
  const filter = input("search", 80, "search");
  filter.required = false;
  filter.value = search;
  filter.placeholder = tr(
    "身份、操作、对象或摘要",
    "Actor, action, resource or digest",
  );
  filter.setAttribute("aria-label", t("filter"));
  toolbar.append(filter, el("button", t("filter"), "secondary"));
  toolbar.onsubmit = (e) => {
    e.preventDefault();
    search = filter.value.trim();
    auditBefore = [];
    void render();
  };
  list.append(toolbar);
  const head = div("row audit-row audit-heading");
  for (const key of ["#", "action", "actor", "outcome", "time"])
    head.append(el("span", t(key)));
  list.append(head);
  for (const event of data.events) {
    const row = button(
      "",
      () => {
        modal(
          event.action,
          pairList([
            ["#", event.sequence],
            [t("time"), event.time],
            [t("actor"), event.actor],
            [tr("角色", "Role"), t(event.role)],
            [t("resource"), event.resource],
            [t("outcome"), event.decision],
            [tr("证据摘要", "Evidence digest"), event.evidence],
            [t("policy"), event.policy],
            [tr("上一条摘要", "Previous digest"), event.previous],
            [t("hash"), event.hash],
          ]),
        );
      },
      "row audit-row",
    );
    const label = el("div");
    label.append(
      el("strong", auditLabel(event.action)),
      el("small", event.resource),
    );
    row.append(
      el("code", "#" + event.sequence),
      label,
      el("span", event.actor),
      el("span", t(event.decision)),
      el("time", date(event.time)),
    );
    list.append(row);
  }
  if (!data.events.length)
    list.append(
      empty(
        tr("无匹配记录", "No matches"),
        tr("请调整筛选词", "Change the filter"),
      ),
    );
  const pager = div("pager");
  const prev = button(t("previous"), () => {
    auditBefore.pop();
    return render();
  });
  prev.disabled = !before;
  const next = button(t("next"), () => {
    auditBefore.push(data.events.at(-1).sequence);
    return render();
  });
  next.disabled = !data.more;
  pager.append(
    prev,
    el("span", tr("最新序号 ", "Latest sequence ") + "#" + data.head.sequence),
    next,
  );
  list.append(pager);
  content.replaceChildren(list);
  $("updated").textContent = tr("已刷新 ", "Updated ") + date(Date.now());
}
$("login").onsubmit = async (event) => {
  event.preventDefault();
  const form = event.target;
  const submitter = form.querySelector("button");
  if (submitter.disabled) return;
  submitter.disabled = true;
  $("login-message").textContent = "";
  try {
    const data = Object.fromEntries(new FormData(form));
    form.elements.key.value = "";
    const session = await api("session", data);
    auth = session.token;
    context = await api("policy");
    switches?.postMessage("switch");
    resetIdle();
    form.reset();
    $("access").hidden = true;
    $("shell").hidden = false;
    $("signout").hidden = false;
    $("who").textContent = context.actor.id;
    $("version").textContent = "v" + context.version;
    expiryTimer = setTimeout(
      () => {
        clearSession();
        fail(Error("SIGN_IN_REQUIRED"));
      },
      Math.max(0, context.expires - Date.now()),
    );
    sessionCheck = setInterval(checkSession, 15000);
    localize();
    await navigate(context.actor.role === "auditor" ? "audit" : "tasks");
  } catch (e) {
    clearSession();
    fail(e);
  } finally {
    submitter.disabled = false;
  }
};
const switches =
  typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("managed-handoff")
    : null;
if (switches)
  switches.onmessage = () => {
    if (auth) clearSession();
  };
let idleTimer;
function resetIdle() {
  clearTimeout(idleTimer);
  if (auth) idleTimer = setTimeout(lock, 300000);
}
async function checkSession() {
  if (!auth) return;
  const original = auth;
  try {
    await api("policy");
  } catch (e) {
    if (original === auth) clearSession();
    fail(e);
  }
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void checkSession();
});
for (const type of ["pointerdown", "keydown", "wheel", "touchstart"])
  window.addEventListener(type, resetIdle, { passive: true });
function lock() {
  if (!auth) return;
  const request = api("logout", {}).catch(() => {});
  clearSession();
  return request;
}
$("signout").onclick = lock;
$("close").onclick = closeDialog;
$("dialog").oncancel = closeDialog;
$("language").onclick = async () => {
  zh = !zh;
  try {
    localStorage.setItem("cwp-managed-language", zh ? "zh" : "en");
  } catch {}
  localize();
  if (auth) await render();
};
window.addEventListener("pagehide", lock);
localize();
