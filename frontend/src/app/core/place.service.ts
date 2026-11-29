import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { ApiService } from './api.service';
import { I18nService } from './i18n.service';
import { PlaceResult } from './models';

export interface Bias { lat: number; lng: number }

/** Without a known position, rank places around Greater Cairo first rather than the whole world. */
const DEFAULT_BIAS: Bias = { lat: 30.05, lng: 31.25 };

interface PhotonFeature {
  geometry?: { coordinates?: number[] };
  properties?: Record<string, unknown>;
}

/** Same shape the backend builds, for the case where the browser has to ask Photon directly. */
export function photonToPlaces(root: { features?: PhotonFeature[] } | null | undefined): PlaceResult[] {
  const out: PlaceResult[] = [];
  for (const f of root?.features ?? []) {
    const c = f.geometry?.coordinates;
    const p = f.properties ?? {};
    const name = String(p['name'] ?? p['street'] ?? '').trim();
    if (!c || c.length < 2 || !name || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) continue;
    const parts = [name];
    for (const k of ['street', 'district', 'city', 'state', 'country']) {
      const v = String(p[k] ?? '').trim();
      if (v && !parts.includes(v)) parts.push(v);
    }
    out.push({ name, displayName: parts.join(', '), lat: c[1], lng: c[0] });
  }
  return out;
}

@Injectable({ providedIn: 'root' })
export class PlaceService {
  private api = inject(ApiService);
  private i18n = inject(I18nService);

  /** Backend first (cached, proper User-Agent), then Photon straight from the browser. Throws only if both fail. */
  async search(query: string, bias?: Bias | null, limit = 6): Promise<PlaceResult[]> {
    bias = bias ?? DEFAULT_BIAS;
    try {
      const res = await firstValueFrom(
        this.api.getUnwrapped<{ results: PlaceResult[] }>('/api/maps/search', {
          q: query, limit, ...(bias ? { lat: bias.lat, lng: bias.lng } : {}),
        }).pipe(timeout(9000)),
      );
      return res?.results ?? [];
    } catch {
      const lang = this.i18n.lang() === 'en' ? '&lang=en' : '';
      const b = bias ? `&lat=${bias.lat}&lon=${bias.lng}` : '';
      const r = await this.fetchJson(`https://photon.komoot.io/api/?limit=${limit}${lang}${b}&q=${encodeURIComponent(query)}`);
      return photonToPlaces(r);
    }
  }

  /** A readable name for a point, or null when nothing could be found (never throws). */
  async reverse(lat: number, lng: number): Promise<string | null> {
    try {
      const res = await firstValueFrom(
        this.api.getUnwrapped<{ results: PlaceResult[] }>('/api/maps/reverse', { lat, lng }).pipe(timeout(6000)),
      );
      const hit = res?.results?.[0];
      if (hit) return hit.displayName || hit.name;
    } catch { /* fall through to the direct call */ }
    try {
      const lang = this.i18n.lang() === 'en' ? '&lang=en' : '';
      const r = await this.fetchJson(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&limit=1${lang}`);
      const hit = photonToPlaces(r)[0];
      return hit ? hit.displayName : null;
    } catch {
      return null;
    }
  }

  private async fetchJson(url: string): Promise<{ features?: PhotonFeature[] }> {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    try {
      const res = await fetch(url, { signal: ctl.signal });
      if (!res.ok) throw new Error(String(res.status));
      return await res.json();
    } finally {
      clearTimeout(t);
    }
  }
}
