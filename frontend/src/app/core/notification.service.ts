import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { AppNotification } from './models';
import { Observable, Subject, tap } from 'rxjs';
import { Client } from '@stomp/stompjs';
import SockJS from 'sockjs-client';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private api = inject(ApiService);
  private auth = inject(AuthService);

  readonly unreadCount = signal(0);
  readonly notifications = signal<AppNotification[]>([]);
  readonly toast = signal<AppNotification | null>(null);
  readonly panelOpen = signal(false);
  private queue: AppNotification[] = [];

  private incomingSubject = new Subject<AppNotification>();
  readonly incoming$: Observable<AppNotification> = this.incomingSubject.asObservable();

  private stomp?: Client;
  private toastTimer?: ReturnType<typeof setTimeout>;

  refreshUnread(): Observable<number> {
    return this.api.get<number>('/api/notifications/me/unread-count').pipe(
      tap((n) => this.unreadCount.set(n)),
    );
  }

  load(): Observable<AppNotification[]> {
    return this.api.get<AppNotification[]>('/api/notifications/me').pipe(
      tap((list) => this.notifications.set(list)),
    );
  }

  markAllRead(): Observable<unknown> {
    return this.api.put('/api/notifications/me/read-all', {}).pipe(
      tap(() => this.unreadCount.set(0)),
    );
  }

  connect(): void {
    const userId = this.auth.currentUserId();
    const token = this.auth.token();
    if (!userId || this.stomp?.active) return;

    this.stomp = new Client({
      webSocketFactory: () => new SockJS(`${environment.gatewayUrl}/ws/notifications`),
      connectHeaders: token ? { Authorization: `Bearer ${token}` } : {},
      reconnectDelay: 5000,
      onConnect: () => {
        this.stomp?.subscribe(`/topic/notifications.${userId}`, (frame) => {
          try {
            const notification = JSON.parse(frame.body) as AppNotification;
            this.notifications.update((list) => [notification, ...list]);
            this.unreadCount.update((n) => n + 1);
            this.showToast(notification);
            this.incomingSubject.next(notification);
          } catch {}
        });
      },
    });
    this.stomp.activate();
  }

  disconnect(): void {
    this.stomp?.deactivate();
    this.stomp = undefined;
  }

  togglePanel(): void {
    const open = !this.panelOpen();
    this.panelOpen.set(open);
    if (open && this.unreadCount() > 0) {
      this.markAllRead().subscribe({ error: () => {} });
      this.notifications.update((list) => list.map((n) => ({ ...n, read: true })));
    }
  }

  private showToast(notification: AppNotification): void {
    if (this.toast()) {
      this.queue.push(notification);
      return;
    }
    this.display(notification);
  }

  private display(notification: AppNotification): void {
    this.toast.set(notification);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    const ms = notification.type === 'PAYMENT_SUCCEEDED' ? 8000 : 4500;
    this.toastTimer = setTimeout(() => {
      const next = this.queue.shift();
      if (next) this.display(next);
      else this.toast.set(null);
    }, ms);
  }
}
