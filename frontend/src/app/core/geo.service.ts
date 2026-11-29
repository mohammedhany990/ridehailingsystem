import { Injectable } from '@angular/core';

export interface GeoPoint { lat: number; lng: number }
export interface GeoFix extends GeoPoint { accuracy: number }
export type GeoResult =
  | { ok: true; fix: GeoFix }
  | { ok: false; reason: 'unavailable' | 'denied' | 'failed'; code?: number; message?: string };

/** One line of what the browser actually said, so a wrong location can be diagnosed instead of guessed at. */
export function describeGeo(r: GeoResult): string {
  if (r.ok) return `Browser location: ±${Math.round(r.fix.accuracy)} m (${r.fix.lat.toFixed(4)}, ${r.fix.lng.toFixed(4)})`;
  if (r.reason === 'unavailable') return 'Browser location unavailable (needs https or localhost).';
  return `Browser location error${r.code ? ' code ' + r.code : ''}: ${r.message || r.reason}`;
}

export function isBrave(): boolean {
  return !!(navigator as unknown as { brave?: unknown }).brave;
}

/** A browser fix worse than this is a Wi-Fi/IP guess, not the user's position. */
export const GOOD_ACCURACY_M = 300;

/**
 * Laptops have no GPS, so the browser often returns a city-level guess (e.g. central Cairo).
 * The user can correct it by tapping the map; that choice is remembered here and wins over browser guesses.
 */
@Injectable({ providedIn: 'root' })
export class GeoService {
  private readonly key = 'ryde.manualLocation';

  saved(): GeoPoint | null {
    try {
      const v = JSON.parse(localStorage.getItem(this.key) ?? 'null');
      return v && Number.isFinite(v.lat) && Number.isFinite(v.lng) ? { lat: v.lat, lng: v.lng } : null;
    } catch {
      return null;
    }
  }

  save(p: GeoPoint): void {
    try { localStorage.setItem(this.key, JSON.stringify({ lat: p.lat, lng: p.lng })); } catch { /* private mode */ }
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
        : { ok: false, reason: 'failed', message: 'no position received within ' + Math.round(maxMs / 1000) + ' s' };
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
