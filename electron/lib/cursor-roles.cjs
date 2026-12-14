"use strict";
const selectors = {
  default: "html, body, *",
  pointer: "a, a *, button, button *, [role=button], [role=button] *",
  text: "input:not([type=button]):not([type=submit]), textarea, [contenteditable=true]",
  wait: '[aria-busy=true], [aria-busy=true] *, [data-cursor-role=wait], [data-cursor-role=wait] *, [style*="cursor: wait"]',
  "not-allowed": '[disabled], [disabled] *, [aria-disabled=true], [aria-disabled=true] *, [data-cursor-role=not-allowed], [data-cursor-role=not-allowed] *, [style*="cursor: not-allowed"]',
};
function cursorRoleRules(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "";
  const roles = {};
  for (const role of Object.keys(selectors)) {
    const value = input[role];
    if (typeof value === "string" && value.length <= 800000 && /^data:image\/(?:png|svg\+xml|gif|x-icon|vnd\.microsoft\.icon);base64,[a-z0-9+/=]+$/i.test(value)) roles[role] = value;
  }
  if (!Object.keys(roles).length) return "";
  return Object.keys(selectors).map((role) => {
    const value = roles[role]; if (!value && !roles.default) return "";
    return `${selectors[role]} { cursor: ${value ? `url("${value}") 2 2, ${role}` : role} !important; }`;
  }).filter(Boolean).join("\n");
}
module.exports = { cursorRoleRules };
