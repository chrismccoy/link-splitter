export const parseTrustProxy = (raw) => {
  const value = (raw ?? "").trim();
  if (value === "") return false;
  const lowered = value.toLowerCase();
  if (lowered === "true") return true;
  if (lowered === "false") return false;
  return /^[+-]?\d+$/.test(value) ? Number(value) : value;
};
