export function alpha(value) {
  const normalized = String(value).trim().toLowerCase();
  const parts = normalized.split("-");
  const head = parts[0] ?? "";
  const tail = parts.slice(1).join("-");
  return { head, tail, length: normalized.length };
}
