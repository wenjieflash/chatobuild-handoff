export function fireAndForget() {
  Promise.resolve(1).then(() => {
    throw new Error("unhandled");
  });
}
