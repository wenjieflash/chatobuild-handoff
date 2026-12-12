/* global window */
const styles = {
  card: {
    margin: "8px 12px",
    padding: "12px 14px",
    border: "1px solid var(--dsw-alias-border-subtle, #d8d8d8)",
    borderRadius: "10px",
    background: "var(--dsw-alias-bg-raised, #fff)",
    color: "var(--dsw-alias-text-primary, #222)",
    font: "13px/1.5 system-ui, sans-serif",
  },
  title: { margin: "0 0 6px", fontSize: "14px", fontWeight: 600 },
  muted: { color: "var(--dsw-alias-text-secondary, #666)", margin: "0 0 8px" },
  row: {
    display: "flex",
    gap: "10px",
    alignItems: "flex-start",
    margin: "4px 0",
  },
  status: { fontWeight: 600 },
  button: { marginTop: "8px", padding: "4px 10px", cursor: "pointer" },
};

/**
 * Build the copy action component.
 *
 * @param {Record<string, any>} React React.
 * @returns {Function} Component.
 */
function createCopyButton(React) {
  const h = React.createElement;
  return function CopyButton({ sessionId }) {
    const [copied, setCopied] = React.useState(false);
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(
          `handoff ${sessionId}: 请确认目标、验收、约束、下一步，然后调用 handoff_review。`,
        );
        setCopied(true);
      } catch {
        setCopied(false);
      }
    };
    return h(
      React.Fragment,
      null,
      h(
        "button",
        { type: "button", style: styles.button, onClick: copy },
        "复制审核清单",
      ),
      h(
        "p",
        { role: "status", "aria-live": "polite", style: styles.muted },
        copied ? "已复制。" : " ",
      ),
    );
  };
}

/**
 * Build the card components with the host React runtime.
 *
 * @param {Record<string, any>} React React.
 * @returns {{ ReviewCard: Function }} Components.
 */
function components(React) {
  const h = React.createElement;
  const CopyButton = createCopyButton(React);

  function ReviewCard(props) {
    const [checked, setChecked] = React.useState(false);
    const sessionId = props.sessionId ?? "unknown";
    return h(
      "section",
      { style: styles.card, "aria-labelledby": "handoff-review-title" },
      h("h2", { id: "handoff-review-title", style: styles.title }, "交接审核"),
      h("p", { style: styles.muted }, `会话 ${sessionId}`),
      h(
        "p",
        { style: styles.muted },
        "此卡片只做本地核对。批准请调用 handoff_review，由 Host 原生审批确认。",
      ),
      h(
        "label",
        { style: styles.row },
        h("input", {
          type: "checkbox",
          checked,
          "aria-describedby": "handoff-review-hint",
          onChange: (event) => setChecked(event.target.checked),
        }),
        h(
          "span",
          { id: "handoff-review-hint" },
          "我已核对目标、验收、约束和下一步",
        ),
      ),
      h(
        "p",
        { role: "status", "aria-live": "polite", style: styles.status },
        checked ? "本地核对完成；仍需 Host 审核记录批准。" : "尚未核对。",
      ),
      h(CopyButton, { sessionId }),
    );
  }

  return { ReviewCard };
}

window.__ModuleLoader__.load({
  id: "@chatobuild/dsh-handoff",
  factory(require) {
    const React = require("react");
    const { ReviewCard } = components(React);
    return {
      inject: ["slots"],
      apply(ctx) {
        ctx.slots.inject("conversation.composer.dock", () =>
          ctx.slots.register(
            {
              name: "conversation.composer.dock",
              id: "handoff-review-card",
              order: 40,
            },
            ReviewCard,
          ),
        );
      },
    };
  },
});
