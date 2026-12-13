/* global window */
window.__ModuleLoader__.load({
  id: "@chatobuild/dsh-handoff",
  factory(require) {
    const React = require("react");
    const h = React.createElement;
    const styles = {
      button: {
        marginLeft: "8px",
        padding: "0 10px",
        height: "22px",
        minWidth: "56px",
        boxSizing: "border-box",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flex: "0 0 auto",
        whiteSpace: "nowrap",
        border: "1px solid var(--dsw-alias-border-subtle, #d8d8d8)",
        borderRadius: "999px",
        background: "var(--dsw-alias-bg-raised, #fff)",
        color: "var(--dsw-alias-text-primary, #222)",
        font: "12px/20px system-ui, sans-serif",
        cursor: "pointer",
      },
      error: {
        marginLeft: "8px",
        color: "var(--dsw-alias-text-danger, #b42318)",
        font: "12px/1.6 system-ui, sans-serif",
      },
    };

    function HandoffEntry(props) {
      const [state, setState] = React.useState("idle");
      const [error, setError] = React.useState("");
      const start = async () => {
        setState("sending");
        try {
          const text =
            "请用 handoff_prepare 把当前会话整理成交接包，maxMessages=10。生成后告诉我 handoffId、packageHash 和审核卡路径，并等待我审核。";
          const result = await props.startHandoff(text);
          setState(result === false ? "error" : "sent");
        } catch (failure) {
          const message =
            failure instanceof Error ? failure.message : String(failure);
          console.error("handoff entry:", failure);
          setError(message);
          setState("error");
        }
      };
      return h(
        "span",
        null,
        h(
          "button",
          {
            type: "button",
            style: styles.button,
            disabled: state === "sending",
            title: "准备当前会话的交接包",
            "aria-label": "交接",
            onClick: start,
          },
          state === "sending"
            ? "准备中…"
            : state === "sent"
              ? "已发起"
              : "交接",
        ),
        state === "error"
          ? h("span", { style: styles.error }, "发起失败")
          : null,
      );
    }

    return {
      inject: ["slots"],
      apply(ctx) {
        ctx.slots.inject("conversation.composer.dock", () =>
          ctx.slots.register(
            {
              name: "conversation.composer.dock",
              // Replace the old PM command-bar cell; the handoff entry sits after context usage.
              id: "wb-panel-host",
              order: 30,
              inject: (sessionId) => ({
                startHandoff: async (text) => {
                  try {
                    const result = await ctx.remote.session.prompt({
                      requestId: crypto.randomUUID(),
                      sessionId,
                      mode: "queue",
                      content: [{ type: "text", text }],
                      clientTimeZone:
                        Intl.DateTimeFormat().resolvedOptions().timeZone,
                    });
                    return result?.ok === true;
                  } catch {
                    return false;
                  }
                },
              }),
            },
            HandoffEntry,
          ),
        );
      },
    };
  },
});
