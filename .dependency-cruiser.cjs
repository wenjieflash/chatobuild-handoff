/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "core-no-host-or-node-io",
      severity: "error",
      from: { path: "^packages/handoff-core/src" },
      to: {
        path: "^(node:(fs|http|https|child_process|net|tls)|@deepseek-ai/|.*client)",
      },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "(^|/)node_modules/" },
    tsConfig: { fileName: "jsconfig.json" },
    reporterOptions: {
      dot: { collapsePattern: "node_modules/[^/]+" },
    },
  },
};
