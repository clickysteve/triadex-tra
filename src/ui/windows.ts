/** Slop Factory windows: a title bar you can drag, a close box, paper inside. */
import { h } from './dom';

let top = 100;

export class Win {
  readonly el: HTMLElement;
  readonly body = h('div', { class: 'wbody' });
  private opener: HTMLElement | null = null;
  onOpen: () => void = () => {};

  constructor(title: string, cls: string) {
    const bar = h('div', { class: 'wbar' }, h('button', { class: 'wclose', type: 'button', 'aria-label': `Close ${title}`, title: 'Close', onclick: () => this.close() }), h('span', {}, title));
    this.el = h('div', { class: `win ${cls}`, role: 'dialog', 'aria-label': title, tabindex: -1, hidden: true }, bar, this.body);
    this.el.addEventListener('pointerdown', () => (this.el.style.zIndex = String(++top)));
    this.el.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      this.close();
    });
    let from: [number, number] | null = null;
    bar.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).tagName === 'BUTTON') return;
      from = [e.clientX - this.el.offsetLeft, e.clientY - this.el.offsetTop];
      bar.setPointerCapture(e.pointerId);
    });
    bar.addEventListener('pointermove', (e) => {
      if (!from || !bar.hasPointerCapture(e.pointerId)) return;
      this.el.style.left = `${Math.max(60 - this.el.offsetWidth, Math.min(innerWidth - 60, e.clientX - from[0]))}px`;
      this.el.style.top = `${Math.max(0, Math.min(innerHeight - 40, e.clientY - from[1]))}px`;
    });
    document.body.append(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }
  toggle(): void {
    if (this.open) this.close();
    else this.show();
  }
  show(): void {
    this.opener = document.activeElement as HTMLElement | null;
    this.onOpen();
    this.el.hidden = false;
    this.el.style.zIndex = String(++top);
    this.el.focus({ preventScroll: true });
  }
  close(): void {
    this.el.hidden = true;
    this.opener?.focus({ preventScroll: true });
  }
}

export function toast(text: string): void {
  document.querySelector('.toast')?.remove();
  const t = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), 3200);
}

export function saveFile(name: string, data: BlobPart, type: string): void {
  const a = h('a', { href: URL.createObjectURL(new Blob([data], { type })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
