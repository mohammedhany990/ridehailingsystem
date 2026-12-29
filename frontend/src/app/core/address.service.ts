import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { ApiService } from './api.service';
import { I18nService, Lang } from './i18n.service';

export interface AddressText {
  text: string;
  language: Lang;
  fallback: boolean;
}

interface PhotonFeature {
  geometry?: { coordinates?: number[] };
  properties?: Record<string, unknown>;
}

const CACHE_MAX = 200;

export function languageOf(text: string | null | undefined): Lang | null {
  return text ? scriptOf(text) : null;
}

export function formatAddress(text: string, lang: Lang): string {
  if (!text) return text;
  return lang === 'ar' && /[؀-ۿ]/.test(text) ? text.replace(/\s*,\s*/g, '، ') : text;
}

function scriptOf(text: string): Lang | null {
  if (/[\u0600-\u06FF]/.test(text)) return 'ar';
  if (/[A-Za-z]/.test(text)) return 'en';
  return null;
}

/** Drops the parts of a label written in the other script and keeps what the interface can show. */
export function cleanLabel(text: string, lang: Lang): string | null {
  const parts = text.split(/[,،]/).map((part) => part.trim()).filter(Boolean);
  const keep = parts.filter((part) => {
    const script = scriptOf(part);
    return script === null || script === lang;
  });
  return keep.length ? keep.join(lang === 'ar' ? '، ' : ', ') : null;
}

/**
 * A rider's chosen address keeps the place name they picked exactly as they wrote it, and takes the
 * rest of its parts in the interface language, so a sheet never shows half an address in the other script.
 */
export function storedLabel(text: string, lang: Lang): string {
  const parts = text.split(/[,،]/).map((part) => part.trim()).filter(Boolean);
  if (!parts.length) return text;
  const [place, ...rest] = parts;
  const keep = rest.filter((part) => {
    const script = scriptOf(part);
    return script === null || script === lang;
  });
  return formatAddress([`\u2068${place}\u2069`, ...keep].join(', '), lang);
}

/** The language the rider wrote their own place name in, when it is not the interface language. */
export function placeLanguage(text: string, lang: Lang): Lang | null {
  const place = text.split(/[,،]/)[0]?.trim() ?? '';
  const script = scriptOf(place);
  return script && script !== lang ? script : null;
}

@Injectable({ providedIn: 'root' })
export class AddressService {
  private api = inject(ApiService);
  private i18n = inject(I18nService);
  private cache = new Map<string, AddressText>();

  label(lat: number, lng: number, lang: Lang = this.i18n.lang()): Promise<AddressText | null> {
    return this.lookup(lat, lng, lang, false);
  }

  private async lookup(lat: number, lng: number, lang: Lang, retried: boolean): Promise<AddressText | null> {
    const key = `${lat.toFixed(5)},${lng.toFixed(5)},${lang}`;
    const hit = this.cache.get(key);
    if (hit) return hit;

    const text = await this.fetchLabel(lat, lng, lang);
    if (!text) {
      if (retried) return null;
      const other: Lang = lang === 'en' ? 'ar' : 'en';
      const fallback = await this.lookup(lat, lng, other, true);
      if (!fallback) return null;
      return this.remember(key, { text: fallback.text, language: fallback.language, fallback: true });
    }

    const actual = scriptOf(text);
    const result: AddressText = { text, language: actual ?? lang, fallback: actual !== null && actual !== lang };
    return this.remember(key, result);
  }

  private remember(key: string, value: AddressText): AddressText {
    if (this.cache.size >= CACHE_MAX) this.cache.clear();
    this.cache.set(key, value);
    return value;
  }

  private async fetchLabel(lat: number, lng: number, lang: Lang): Promise<string | null> {
    try {
      const res = await firstValueFrom(
        this.api.getUnwrapped<{ results: { name: string; displayName: string }[] }>('/api/maps/reverse', { lat, lng, lang }).pipe(timeout(6000)),
      );
      const hit = res?.results?.[0];
      if (hit) return cleanLabel(hit.displayName || hit.name || '', lang);
    } catch {
      return this.direct(lat, lng, lang);
    }
    return this.direct(lat, lng, lang);
  }

  private async direct(lat: number, lng: number, lang: Lang): Promise<string | null> {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    try {
      const langParam = lang === 'en' ? '&lang=en' : '';
      const res = await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&limit=1${langParam}`, { signal: ctl.signal });
      if (!res.ok) return null;
      const root = (await res.json()) as { features?: PhotonFeature[] };
      const f = root?.features?.[0];
      if (!f) return null;
      const p = f.properties ?? {};
      const parts: string[] = [];
      for (const k of ['name', 'street', 'district', 'city', 'state', 'country']) {
        const v = String(p[k] ?? '').trim();
        if (v && !parts.includes(v)) parts.push(v);
      }
      return parts.length ? cleanLabel(parts.join(', '), lang) : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}
