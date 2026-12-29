import { Injectable, NgZone, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { I18nService } from './i18n.service';
import { notificationText } from './notification-text';
import { ToastService } from './toast.service';
import { AppNotification } from './models';
import { Observable, Subject, map, tap } from 'rxjs';
import { Client } from '@stomp/stompjs';
import SockJS from 'sockjs-client';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private api = inject(ApiService);
  private auth = inject(AuthService);
  private i18n = inject(I18nService);
  private zone = inject(NgZone);
  private toasts = inject(ToastService);

  readonly unreadCount = signal(0);
  readonly notifications = signal<AppNotification[]>([]);
  readonly panelOpen = signal(false);
  private queue: AppNotification[] = [];

  private incomingSubject = new Subject<AppNotification>();
  readonly incoming$: Observable<AppNotification> = this.incomingSubject.asObservable();

  private stomp?: Client;
  private showingToast = false;
  private syncTimer?: ReturnType<typeof setInterval>;
  private seen = new Set<string>();

  private static items(body: unknown): AppNotification[] {
    if (Array.isArray(body)) return body as AppNotification[];
    const content = (body as { content?: unknown } | null)?.content;
    return Array.isArray(content) ? (content as AppNotification[]) : [];
  }

  refreshUnread(): Observable<number> {
    return this.api.get<number>('/api/notifications/me/unread-count').pipe(
      tap((n) => this.unreadCount.set(n)),
    );
  }

  load(): Observable<AppNotification[]> {
    return this.api.get<unknown>('/api/notifications/me').pipe(
      map((body) => NotificationService.items(body)),
      tap((list) => {
        this.notifications.set(list);
        list.forEach((n) => this.seen.add(n.id));
      }),
    );
  }

  private catchUp(): void {
    if (!this.auth.token()) return;
    this.api.get<unknown>('/api/notifications/me').subscribe({
      next: (body) => {
        const list = NotificationService.items(body);
        const fresh = list.filter((n) => !this.seen.has(n.id) && !n.read && Date.now() - new Date(n.createdAt).getTime() < 180000);
        list.forEach((n) => this.seen.add(n.id));
        if (fresh.length === 0) return;
        this.notifications.set(list);
        this.unreadCount.update((n) => Math.max(n, fresh.length));
        console.debug('[notif] catchup', fresh.map((n) => n.type).join(','));
        [...fresh].reverse().forEach((n) => {
          this.showToast(n);
          this.incomingSubject.next(n);
        });
        this.refreshUnread().subscribe({ error: () => {} });
      },
      error: () => {},
    });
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
      // The server now asks for heartbeats and sends its own, so a connection that dies silently is
      // detected within one interval and the client reconnects instead of waiting on a dead socket.
      heartbeatIncoming: 10000,
      heartbeatOutgoing: 10000,
      onConnect: () => {
        this.catchUp();
        // stompjs is not zone-patched, so a frame arrives outside Angular's zone: the state changes and
        // nothing re-renders, because no change-detection pass is scheduled. Everything the socket
        // delivers is handed back to the zone here, at the one boundary where the event enters the app,
        // so every consumer (the bell, the toast, the rider's sheet) renders for the same reason.
        this.stomp?.subscribe(`/topic/notifications.${userId}`, (frame) => this.zone.run(() => {
          let notification: AppNotification;
          try {
            notification = JSON.parse(frame.body) as AppNotification;
          } catch {
            return;
          }
          // Diagnostic, test-only: whether the notification service hands this event on at all.
          console.debug('[notif] socket', notification.type, notification.id);
          if (this.seen.has(notification.id)) {
            console.debug('[notif] socket dropped as already seen', notification.type, notification.id);
            return;
          }
          this.seen.add(notification.id);
          this.notifications.update((list) => [notification, ...(Array.isArray(list) ? list : [])]);
          this.unreadCount.update((n) => n + 1);
          this.showToast(notification);
          this.incomingSubject.next(notification);
        }));
      },
    });
    this.stomp.activate();
    if (this.syncTimer) clearInterval(this.syncTimer);
    this.syncTimer = setInterval(() => this.catchUp(), 15000);
  }

  disconnect(): void {
    this.stomp?.deactivate();
    this.stomp = undefined;
    if (this.syncTimer) clearInterval(this.syncTimer);
    this.syncTimer = undefined;
    this.seen.clear();
    this.queue = [];
    this.showingToast = false;
    this.toasts.dismissAll();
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
    if (this.showingToast) {
      this.queue.push(notification);
      return;
    }
    this.display(notification);
  }

  private display(notification: AppNotification): void {
    const text = notificationText(notification, this.i18n.lang());
    this.showingToast = true;
    this.toasts.show({
      title: text.title,
      body: text.body,
      tone: 'info',
      testId: 'toast',
      durationMs: notification.type === 'PAYMENT_SUCCEEDED' ? 8000 : 4500,
      onDismiss: () => {
        this.showingToast = false;
        const next = this.queue.shift();
        if (next) this.display(next);
      },
    });
  }
}
