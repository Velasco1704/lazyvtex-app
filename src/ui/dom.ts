export type Child = Node | string | number | boolean | null | undefined | readonly Child[];
export type Listener = (ev: never) => unknown;
export type AttrValue = string | number | boolean | null | undefined | Partial<CSSStyleDeclaration> | Listener;
type EventAttrs = {
  readonly [K in keyof HTMLElementEventMap as `on${K}`]?: ((ev: HTMLElementEventMap[K]) => unknown) | null;
};
export type Attrs = EventAttrs & {
  readonly class?: string | null | false;
  readonly style?: string | Partial<CSSStyleDeclaration> | null;
  readonly [name: string]: AttrValue;
};
const isListener = (v: unknown): v is EventListener => typeof v === 'function';
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && 'nodeType' in v && !!v.nodeType;
type Leaf = Exclude<Child, readonly Child[]>;
const isList = (v: Child): v is readonly Child[] => Array.isArray(v);
const flatKids = (kids: readonly Child[]): Leaf[] => {
  const out: Leaf[] = [];
  const walk = (list: readonly Child[]): void => {
    for (const kid of list) {
      if (isList(kid)) walk(kid);
      else out.push(kid);
    }
  };
  walk(kids);
  return out;
};
export function $<E extends Element = HTMLElement>(sel: string, root: ParentNode = document): E | null {
  return root.querySelector<E>(sel);
}
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Attrs | null,
  ...kids: Child[]
): HTMLElementTagNameMap[K];
export function el(tag: string, attrs?: Attrs | null, ...kids: Child[]): HTMLElement;
export function el(tag: string, attrs?: Attrs | null, ...kids: Child[]): HTMLElement {
  const node = document.createElement(tag);
  if (attrs)
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') node.className = String(v);
      else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
      else if (k.startsWith('on') && isListener(v)) node.addEventListener(k.slice(2), v);
      else if (typeof v === 'boolean') {
        if (k in node) Object.assign(node, { [k]: v });
        else node.setAttribute(k, '');
      } else node.setAttribute(k, String(v));
    }
  for (const kid of flatKids(kids)) {
    if (kid == null || kid === false || kid === '') continue;
    node.append(isNode(kid) ? kid : document.createTextNode(String(kid)));
  }
  return node;
}
export function fill(node: ParentNode, ...kids: Child[]): void {
  const next = flatKids(kids)
    .filter((k) => k != null && k !== false && k !== '')
    .map((k) => (isNode(k) ? k : typeof k === 'string' ? k : String(k)));
  const now = node.childNodes;
  if (next.length === now.length && next.length > 0 && next.every((k, i) => k === now[i])) return;
  node.replaceChildren(...next);
}
export function entering(root: Element, draw: () => void): void {
  const fresh = root.childElementCount === 0;
  draw();
  if (fresh) root.firstElementChild?.classList.add('enter');
}
