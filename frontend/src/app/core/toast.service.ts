import { Injectable, signal } from '@angular/core';

export type ToastTone = 'info' | 'notice' | 'error';
export type ToastDismissReason = 'user' | 'swipe' | 'timeout';

export interface ToastInput {
  title?: string;
  body: string;
  tone?: ToastTone;
  durationMs?: number;
  testId?: string;
  onDismiss?: (reason: ToastDismissReason) => void;
}

export interface Toast {
  id: number;
  title: string;
  body: string;
  tone: ToastTone;
  durationMs: number;
  testId: string;
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<Toast[]>([]);
  private seq = 0;
  private timers = new Map<number, ReturnType<typeof setTimeout>>();
  private dismissals = new Map<number, (reason: ToastDismissReason) => void>();

  show(input: ToastInput): number {
    const id = ++this.seq;
    const toast: Toast = {
      id,
      title: input.title ?? '',
      body: input.body,
      tone: input.tone ?? 'info',
      durationMs: input.durationMs ?? 4500,
      testId: input.testId ?? 'toast',
    };
    const visible = this.toasts();
    if (visible.length >= 3) this.dismiss(visible[0].id, 'timeout');
    if (input.onDismiss) this.dismissals.set(id, input.onDismiss);
    this.timers.set(
      id,
      setTimeout(() => this.dismiss(id, 'timeout'), toast.durationMs),
    );
    this.toasts.update((list) => [...list, toast]);
    return id;
  }

  dismiss(id: number, reason: ToastDismissReason = 'user'): void {
    const timer = this.timers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(id);
    }
    if (!this.toasts().some((t) => t.id === id)) return;
    this.toasts.update((list) => list.filter((t) => t.id !== id));
    const done = this.dismissals.get(id);
    this.dismissals.delete(id);
    done?.(reason);
  }

  dismissAll(reason: ToastDismissReason = 'user'): void {
    [...this.toasts()].forEach((t) => this.dismiss(t.id, reason));
  }
}
