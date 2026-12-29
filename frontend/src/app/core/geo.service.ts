import { Injectable, inject } from '@angular/core';
import { AddressService } from './address.service';
import { I18nService } from './i18n.service';

export interface GeoPoint { lat: number; lng: number }
export interface SavedPoint extends GeoPoint { label?: string; labelLang?: 'en' | 'ar' }
export interface GeoFix extends GeoPoint { accuracy: number }
export type GeoResult =
  | { ok: true; fix: GeoFix }
  | { ok: false; reason: 'unavailable' | 'denied' | 'failed'; code?: number; message?: string };

/** One line of what the browser actually said, so a wrong location can be diagnosed instead of guessed at. */
export function describeGeo(r: GeoResult, t: (key: string) => string = (k) => k): string {
  if (r.ok) return `${t('geo.ok')}: ±${Math.round(r.fix.accuracy)} m (${r.fix.lat.toFixed(4)}, ${r.fix.lng.toFixed(4)})`;
  if (r.reason === 'unavailable') return t('geo.unavailable');
  return `${t('geo.error')}${r.code ? ' ' + r.code : ''}: ${r.code ? '' : t('geo.timeout')}`.replace(/: $/, '');
}

export function isBrave(): boolean {
  return !!(navigator as unknown as { brave?: unknown }).brave;
}

/** A browser fix worse than this is a Wi-Fi/IP guess, not the user's position. */
export const GOOD_ACCURACY_M = 300;

/**
 * The browser can report a precise but wrong position (Brave on Linux, VPNs, Wi-Fi databases), so a detected
 * fix is never used until the user confirms it. What the user confirmed, searched for or tapped is remembered
 * here and wins over any later browser guess.
 */
@Injectable({ providedIn: 'root' })
export class GeoService {
  private readonly key = 'ryde.manualLocation';
  private addresses = inject(AddressService);
  private i18n = inject(I18nService);

  constructor() {
    this.applyUrlOverride();
  }

  /** Dev override for machines without GPS: open the app with ?loc=30.19,31.31 to use that point as the saved location. */
  private applyUrlOverride(): void {
    try {
      const raw = new URLSearchParams(window.location.search).get('loc');
      if (!raw) return;
      const [lat, lng] = raw.split(',').map((v) => Number(v.trim()));
      if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        void this.remember({ lat, lng });
      }
    } catch { /* ignore */ }
  }

  saved(): SavedPoint | null {
    try {
      const v = JSON.parse(localStorage.getItem(this.key) ?? 'null');
      return v && Number.isFinite(v.lat) && Number.isFinite(v.lng)
        ? { lat: v.lat, lng: v.lng, label: typeof v.label === 'string' ? v.label : undefined, labelLang: v.labelLang }
        : null;
    } catch {
      return null;
    }
  }

  save(p: GeoPoint, label?: string, labelLang?: 'en' | 'ar'): void {
    try { localStorage.setItem(this.key, JSON.stringify({ lat: p.lat, lng: p.lng, label, labelLang })); } catch { /* private mode */ }
  }

  /** Save now, then look up a readable name for the point and attach it if the saved point is still this one. */
  async remember(p: GeoPoint, label?: string): Promise<string | undefined> {
    this.save(p, label, label ? this.i18n.lang() : undefined);
    if (label) return label;
    const found = await this.addresses.label(p.lat, p.lng, this.i18n.lang());
    const cur = this.saved();
    if (found && cur && cur.lat === p.lat && cur.lng === p.lng) this.save(p, found.text, found.language);
    return found?.text;
  }

  clear(): void {
    try { localStorage.removeItem(this.key); } catch { /* ignore */ }
  }

  /** Best fix over up to maxMs; resolves early once accuracy is good. Never returns a cached reading. */
  bestFix(maxMs = 8000): Promise<GeoResult> {
    if (!('geolocation' in navigator) || !window.isSecureContext) {
      return Promise.resolve({ ok: false, reason: 'unavailable' });
    }
    return new Promise((resolve) => {
      let best: GeolocationPosition | null = null;
      let done = false;
      let id: number | undefined;
      const finish = (r: GeoResult) => {
        if (done) return;
        done = true;
        if (id !== undefined) navigator.geolocation.clearWatch(id);
        clearTimeout(timer);
        resolve(r);
      };
      const result = (): GeoResult => best
        ? { ok: true, fix: { lat: best.coords.latitude, lng: best.coords.longitude, accuracy: best.coords.accuracy } }
        : { ok: false, reason: 'failed', message: 'timeout' };
      const timer = setTimeout(() => finish(result()), maxMs);
      id = navigator.geolocation.watchPosition(
        (pos) => {
          if (!best || pos.coords.accuracy < best.coords.accuracy) best = pos;
          if (pos.coords.accuracy <= 100) finish(result());
        },
        (err) => {
          if (best) return;
          finish({ ok: false, reason: err.code === err.PERMISSION_DENIED ? 'denied' : 'failed', code: err.code, message: err.message });
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
      );
    });
  }
}
