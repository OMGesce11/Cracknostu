export const CURSOR_ROLES = ["default", "pointer", "text", "wait", "not-allowed"] as const;
export type CursorRole = typeof CURSOR_ROLES[number];
export type CursorRoles = Partial<Record<CursorRole, string>>;
export const CURSOR_ROLE_LABELS: Record<CursorRole, string> = { default: "Normal Ok", pointer: "Link & Buton", text: "Yazı Yazma", wait: "Yükleniyor", "not-allowed": "Yasak Alan" };
const DATA = /^data:image\/(?:png|svg\+xml|gif|x-icon|vnd\.microsoft\.icon);base64,[a-z0-9+/=]+$/i;
export function validCursorData(value: unknown): value is string { return typeof value === "string" && value.length <= 800_000 && DATA.test(value); }
export function normalizeCursorRoles(value: unknown): CursorRoles {
  const result: CursorRoles = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return result;
  let size = 0;
  for (const role of CURSOR_ROLES) { const data = (value as Record<string, unknown>)[role]; if (validCursorData(data) && size + data.length <= 1_500_000) { result[role] = data; size += data.length; } }
  return result;
}
const SELECTORS: Record<CursorRole, string> = {
  default: "html, body, *",
  pointer: "a, a *, button, button *, [role=button], [role=button] *",
  text: "input:not([type=button]):not([type=submit]), textarea, [contenteditable=true]",
  wait: "[aria-busy=true], [aria-busy=true] *, [data-cursor-role=wait], [data-cursor-role=wait] *, [style*=\"cursor: wait\"]",
  "not-allowed": "[disabled], [disabled] *, [aria-disabled=true], [aria-disabled=true] *, [data-cursor-role=not-allowed], [data-cursor-role=not-allowed] *, [style*=\"cursor: not-allowed\"]",
};
export function cursorRoleRules(input: CursorRoles): string {
  const roles = normalizeCursorRoles(input); if (!Object.keys(roles).length) return "";
  return CURSOR_ROLES.map((role) => {
    const data = roles[role];
    if (!data && !roles.default) return "";
    const css = data ? `url("${data}") 2 2, ${role}` : role;
    return `${SELECTORS[role]} { cursor: ${css} !important; }`;
  }).filter(Boolean).join("\n");
}
