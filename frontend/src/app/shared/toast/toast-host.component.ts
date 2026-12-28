import { Component, inject } from '@angular/core';
import { I18nService } from '../../core/i18n.service';
import { Toast, ToastDismissReason, ToastService } from '../../core/toast.service';
import { TPipe } from '../t.pipe';

interface Drag {
  id: number;
  el: HTMLElement;
  pointerId: number;
  startX: number;
  startY: number;
  dx: number;
  active: boolean;
}

@Component({
  selector: 'app-toast-host',
  standalone: true,
  imports: [TPipe],
  template: `
    <div class="toast-stack" data-testid="toast-stack">
      @for (toast of toasts.toasts(); track toast.id) {
        <div
          class="toast"
          [class.tone-notice]="toast.tone === 'notice'"
          [class.tone-error]="toast.tone === 'error'"
          [attr.role]="toast.tone === 'error' ? 'alert' : 'status'"
          [attr.data-testid]="toast.testId"
          (pointerdown)="onPointerDown($event, toast)"
          (pointermove)="onPointerMove($event, toast)"
          (pointerup)="onPointerUp($event, toast)"
          (pointercancel)="onPointerCancel($event, toast)"
          (click)="onToastClick($event)"
        >
          <div class="toast-text">
            @if (toast.title) {
              <strong>{{ toast.title }}</strong>
            }
            <span>{{ toast.body }}</span>
          </div>
          <button
            class="toast-close"
            type="button"
            [attr.aria-label]="'aria.dismiss' | t"
            [attr.data-testid]="toast.testId + '-close'"
            (click)="onClose($event, toast)"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    :host { display: contents; }
    .toast-stack {
      position: absolute; top: calc(env(safe-area-inset-top, 0px) + 76px); inset-inline: 16px; z-index: 600;
      display: flex; flex-direction: column; gap: 8px; pointer-events: none;
    }
    .toast {
      pointer-events: auto; touch-action: pan-y; user-select: none; -webkit-user-select: none;
      display: flex; align-items: flex-start; gap: 10px;
      background: var(--bg-elev); border: 1px solid var(--brand); border-radius: var(--radius-md);
      padding: 12px 8px 12px 16px; box-shadow: var(--shadow-lg);
      animation: pop var(--dur-med) var(--ease-out);
      transition: transform var(--dur-fast) var(--ease-out), opacity var(--dur-fast) var(--ease-out);
      max-width: 520px; margin-inline: auto; width: 100%;
    }
    [dir='rtl'] .toast { padding: 12px 16px 12px 8px; }
    .toast.tone-notice { border-color: var(--brand); }
    .toast.tone-error { border-color: var(--danger); }
    .toast.dragging { transition: none; cursor: grabbing; }
    .toast.leaving { transition: transform 180ms ease-out, opacity 180ms ease-out; }
    .toast-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; padding-block: 2px; }
    .toast strong { font-size: 14px; }
    .toast span { font-size: 12.5px; color: var(--text-dim); overflow-wrap: anywhere; }
    .toast-close {
      flex: none; width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center;
      background: transparent; border: 1px solid transparent; color: var(--text-dim); cursor: pointer;
    }
    .toast-close:hover { color: var(--text); background: var(--bg-card); }
    .toast-close:focus-visible { outline: none; border-color: var(--brand); box-shadow: var(--ring); }
  `,
})
export class ToastHostComponent {
  readonly toasts = inject(ToastService);
  private i18n = inject(I18nService);
  private drag?: Drag;
  private swallow?: (event: Event) => void;

  onPointerDown(event: PointerEvent, toast: Toast): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('button')) return;
    const el = event.currentTarget as HTMLElement;
    this.drag = {
      id: toast.id,
      el,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dx: 0,
      active: false,
    };
    try {
      el.setPointerCapture(event.pointerId);
    } catch {}
    event.stopPropagation();
  }

  onPointerMove(event: PointerEvent, toast: Toast): void {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId || drag.id !== toast.id) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.active) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        this.resetDrag(drag.el);
        return;
      }
      drag.active = true;
      drag.el.classList.add('dragging');
    }
    drag.dx = dx;
    event.preventDefault();
    event.stopPropagation();
    drag.el.style.transform = `translateX(${dx}px)`;
    drag.el.style.opacity = String(Math.max(0.3, 1 - Math.abs(dx) / 320));
  }

  onPointerUp(event: PointerEvent, toast: Toast): void {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId || drag.id !== toast.id) return;
    const el = drag.el;
    const dx = drag.dx;
    const active = drag.active;
    this.drag = undefined;
    try {
      el.releasePointerCapture(event.pointerId);
    } catch {}
    event.stopPropagation();
    if (!active) return;
    const limit = Math.max(56, el.getBoundingClientRect().width * 0.28);
    if (Math.abs(dx) < limit) {
      this.resetDrag(el);
      return;
    }
    this.swipeOut(toast, el, dx);
  }

  onPointerCancel(event: PointerEvent, toast: Toast): void {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId || drag.id !== toast.id) return;
    this.drag = undefined;
    this.resetDrag(drag.el);
  }

  onToastClick(event: Event): void {
    event.stopPropagation();
  }

  onClose(event: Event, toast: Toast): void {
    event.stopPropagation();
    event.preventDefault();
    const el = (event.target as HTMLElement | null)?.closest<HTMLElement>('.toast');
    if (!el) {
      this.toasts.dismiss(toast.id, 'user');
      return;
    }
    el.classList.add('leaving');
    el.style.opacity = '0';
    setTimeout(() => this.toasts.dismiss(toast.id, 'user'), 120);
  }

  private swipeOut(toast: Toast, el: HTMLElement, dx: number): void {
    el.classList.remove('dragging');
    el.classList.add('leaving');
    el.style.transform = `translateX(${dx > 0 ? 110 : -110}%)`;
    el.style.opacity = '0';
    this.swallowNextClick();
    setTimeout(() => this.toasts.dismiss(toast.id, 'swipe'), 180);
  }

  private resetDrag(el?: HTMLElement): void {
    if (!el) return;
    el.classList.remove('dragging');
    el.style.transform = '';
    el.style.opacity = '';
  }

  private swallowNextClick(): void {
    this.releaseSwallow();
    const handler = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      this.releaseSwallow();
    };
    this.swallow = handler;
    document.addEventListener('click', handler, true);
    setTimeout(() => this.releaseSwallow(handler), 350);
  }

  private releaseSwallow(handler?: (event: Event) => void): void {
    if (!this.swallow || (handler && this.swallow !== handler)) return;
    document.removeEventListener('click', this.swallow, true);
    this.swallow = undefined;
  }
}
