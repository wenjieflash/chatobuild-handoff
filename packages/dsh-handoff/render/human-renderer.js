const LABELS = {
  "goal-state": "目标与当前状态",
  decisions: "已经定下的事",
  superseded: "已经不再采用的说法",
  "code-state": "代码与工作区",
  "next-actions": "接下来",
  constraints: "边界与限制",
};

/**
 * Remove machine prefixes from a human sentence.
 *
 * @param {string} value Text.
 * @returns {string} Clean text.
 */
function clean(value) {
  return value
    .replace(
      /^(用户消息|助手消息|决策|下一步|约束|被取代|工具观察|文件变更[^：:]*)[：:]\s*/,
      "",
    )
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Find orientation text by id suffix.
 *
 * @param {Record<string, any>} state State.
 * @param {string} suffix Id suffix.
 * @returns {string | undefined} Text.
 */
function orientation(state, suffix) {
  const record = (state.records?.statements ?? []).find(
    (/** @type {Record<string, any>} */ item) =>
      String(item.id).endsWith(suffix),
  );
  return record === undefined ? undefined : clean(String(record.text ?? ""));
}

/**
 * Route a record to a human section.
 *
 * @param {Record<string, any>} record Record.
 * @returns {string} Section.
 */
function sectionFor(record) {
  if (record.status === "superseded") {
    return "superseded";
  }
  const raw = String(record.text ?? record.action ?? "");
  if (/^决策[：:]/.test(raw)) {
    return "decisions";
  }
  if (/^下一步[：:]/.test(raw)) {
    return "next-actions";
  }
  if (/^约束[：:]/.test(raw)) {
    return "constraints";
  }
  if (String(record.id).endsWith("plan-next")) {
    return "next-actions";
  }
  if (/^(用户消息|助手消息)[：:]/.test(raw)) {
    return "context";
  }
  return record.section ?? "code-state";
}

/**
 * Build a deduplicated human record list.
 *
 * @param {Record<string, any>} state State.
 * @returns {Array<Record<string, any>>} Records.
 */
function humanRecords(state) {
  const all = [
    ...(state.records?.statements ?? []).map(
      (/** @type {Record<string, any>} */ record) => ({
        ...record,
        section: sectionFor(record),
      }),
    ),
    ...(state.records?.decisions ?? []).map(
      (/** @type {Record<string, any>} */ record) => ({
        ...record,
        section: "decisions",
      }),
    ),
    ...(state.records?.constraints ?? []).map(
      (/** @type {Record<string, any>} */ record) => ({
        ...record,
        section: "constraints",
      }),
    ),
    ...(state.records?.nextActions ?? []).map(
      (/** @type {Record<string, any>} */ record) => ({
        ...record,
        section: "next-actions",
      }),
    ),
  ];
  const seen = new Set();
  return all.filter((record) => {
    const text = clean(String(record.text ?? record.action ?? ""));
    if (record.section === "context" || text.length === 0 || seen.has(text)) {
      return false;
    }
    seen.add(text);
    return true;
  });
}

/**
 * Render one human line.
 *
 * @param {Record<string, any>} record Record.
 * @returns {string} Line.
 */
function humanLine(record) {
  const raw = clean(String(record.text ?? record.action ?? ""));
  const marker =
    record.status === "inferred"
      ? "（推测）"
      : record.status === "conflict"
        ? "⚠️ 冲突："
        : record.status === "stale"
          ? "⚠️ 已过期："
          : record.status === "superseded"
            ? "（已取代）"
            : "";
  const doneWhen =
    typeof record.doneWhen === "string"
      ? `（完成标准：${record.doneWhen}）`
      : "";
  return `- ${marker}${raw}${doneWhen}`;
}

/**
 * Build the status sentence.
 *
 * @param {Record<string, any>} state State.
 * @returns {string} Status.
 */
function statusText(state) {
  return state.blocking === true
    ? "有阻断，需要先补信息"
    : "没有已知阻断，可以进入人工审核";
}

/**
 * Build the next-step sentence.
 *
 * @param {Record<string, any> | undefined} next Next action.
 * @returns {string} Line.
 */
function nextLine(next) {
  if (next === undefined) {
    return "- **下一步**：未记录";
  }
  return `- **下一步**：${clean(String(next.action ?? next.text ?? ""))}`;
}

/**
 * Build a 30-second summary.
 *
 * @param {Record<string, any>} state State.
 * @param {Record<string, any>} context Context.
 * @returns {string[]} Lines.
 */
function summary(state, context) {
  return [
    "## 30 秒摘要",
    "",
    `- **项目**：${(orientation(state, "project-identity") ?? "当前项目").replace(/^项目：/, "")}`,
    `- **位置**：${(orientation(state, "project-milestone") ?? "当前里程碑").replace(/^当前里程碑：/, "")}；${(orientation(state, "project-phase") ?? "当前阶段").replace(/^当前阶段：/, "")}`,
    `- **本次任务**：${context.goal ?? "未填写"}`,
    `- **当前判断**：${statusText(state)}`,
    nextLine(state.records?.nextActions?.[0]),
  ];
}

/**
 * Render one human section.
 *
 * @param {string} id Section id.
 * @param {Array<Record<string, any>>} records Records.
 * @returns {string[]} Lines.
 */
function section(id, records) {
  const label = LABELS[/** @type {keyof typeof LABELS} */ (id)];
  const lines = [`## ${label}`, ""];
  return records.length === 0
    ? [...lines, "_本次没有记录。_", ""]
    : [...lines, ...records.map(humanLine), ""];
}

/**
 * Group records by section.
 *
 * @param {Array<Record<string, any>>} records Records.
 * @returns {Record<string, Array<Record<string, any>>>} Groups.
 */
function groupRecords(records) {
  /** @type {Record<string, Array<Record<string, any>>>} */
  const groups = Object.fromEntries(Object.keys(LABELS).map((id) => [id, []]));
  for (const record of records) {
    const sectionId =
      record.status === "superseded" ? "superseded" : record.section;
    if (groups[sectionId] !== undefined) {
      groups[sectionId].push(record);
    }
  }
  return groups;
}

/**
 * Render the gaps section.
 *
 * @param {Record<string, any>} state State.
 * @returns {string[]} Lines.
 */
function gapSection(state) {
  const lines = ["## 还不确定的事", ""];
  if ((state.gaps ?? []).length === 0) {
    lines.push("_没有已知阻断缺口。仍建议人工确认目标和下一步是否准确。_");
    return lines;
  }
  for (const gap of state.gaps) {
    lines.push(
      `- ${gap.blocking ? "**需要先解决**" : "提示"}：${gap.field}（${gap.reason}）`,
    );
  }
  return lines;
}

/**
 * Render the audit appendix.
 *
 * @param {Record<string, any>} state State.
 * @returns {string[]} Lines.
 */
function appendix(state) {
  const lines = [
    "",
    "## 审计信息（可选）",
    "",
    "| 来源 | 引用 | 哈希 |",
    "|---|---|---|",
  ];
  for (const item of state.provenance ?? []) {
    lines.push(`| ${item.kind} | ${item.ref} | ${item.hash} |`);
  }
  return lines;
}

/**
 * Build the human review card.
 *
 * @param {Record<string, any>} state State.
 * @param {{ handoffId: string, packageHash: string }} context Context.
 * @returns {string} Review Markdown.
 */
function reviewCard(state, context) {
  return [
    "# 人工审核",
    "",
    `- handoffId: ${context.handoffId}`,
    `- packageHash: ${context.packageHash}`,
    `- 阻断：${state.blocking === true ? "是" : "否"}`,
    "",
    "## 请先确认",
    "",
    "- [ ] 项目、里程碑、阶段是否正确",
    "- [ ] 本次目标和验收是否准确",
    "- [ ] 代码状态和下一步是否足够接手",
    "- [ ] 约束和缺口是否说清楚",
    "",
    "## 结论",
    "",
    "- 通过：在审核记录中写明 reviewer 和 packageHash。",
    "- 不通过：指出需要补充或修正的段落。",
    "",
    "本提示不是自动 Continue 授权；不得跳过人工审核。",
  ].join("\n");
}

/**
 * Render a human-friendly handoff.
 *
 * @param {Record<string, any>} state State.
 * @param {{ handoffId: string, packageHash: string, language?: string, title?: string, goal?: string, acceptance?: string[] }} context Context.
 * @returns {{ handoffMarkdown: string, reviewMarkdown: string }} Render result.
 */
export function renderHumanState(state, context) {
  const groups = groupRecords(humanRecords(state));
  const lines = [
    `# 交接说明：${context.title ?? context.goal ?? "当前工作"}`,
    "",
    `> handoffId: ${context.handoffId}`,
    `> packageHash: ${context.packageHash}`,
    "",
    ...summary(state, context),
    "",
  ];
  for (const id of Object.keys(LABELS)) {
    lines.push(...section(id, groups[id] ?? []));
  }
  lines.push(...gapSection(state), ...appendix(state));
  return {
    handoffMarkdown: lines.join("\n"),
    reviewMarkdown: reviewCard(state, context),
  };
}
