export function swallow() {
  try {
    throw new Error("boom");
  } catch {}
}
