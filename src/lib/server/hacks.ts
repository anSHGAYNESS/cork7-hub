/** Local visual tools injected into the proxied Cork7 document. */
import everySkin from "@/assets/hacks/cork7-every-skin.user.js?raw";
import tryOn from "@/assets/hacks/cork7-tryon.user.js?raw";
import macro from "@/assets/hacks/cork7-macro.user.js?raw";

const wrap = (name: string, code: string) => `
<script data-cork7-hack="${name}">
window.addEventListener('load', function () {
  try {
${code}
  } catch (error) { console.warn('[Cork7 hub] ${name}:', error); }
});
</script>`;

export function hackInject(): string {
  return wrap("every-skin", everySkin) + wrap("try-on", tryOn) + wrap("macro", macro);
}
