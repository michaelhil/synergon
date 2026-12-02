// Small helpers for the pages. Nothing here may pull three.js in: the homepage uses it too. Every text goes in with textContent, never as markup.

/** A new element with a class and children (strings become text). */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string | null, ...kids: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const k of kids) if (k !== null && k !== undefined && k !== false) e.append(k);
  return e;
}
/** A button that does not submit a form. */
export function button(label: string, onClick: () => void, cls?: string): HTMLButtonElement {
  const b = h('button', cls, label); b.type = 'button'; b.addEventListener('click', onClick); return b;
}
/** A link to an address of this site. */
export function link(label: string, href: string, cls?: string): HTMLAnchorElement {
  const a = h('a', cls, label); a.href = href; return a;
}
