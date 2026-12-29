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

/** The rider's own part of an address: the place they picked, as they wrote it. */
export function firstPart(text: string): string {
  return (text.split(/[,،]/)[0] ?? '').trim();
}

/** Wraps a run of text so it stays one bidi unit inside the other direction. */
export function isolate(text: string): string {
  return text ? `\u2068${text}\u2069` : text;
}

/**
 * The rider's place name as they wrote it, then the parts the geocoder resolved in the interface
 * language, so both languages carry the same address rather than one of them carrying less.
 */
export function composeAddress(place: string, stored: string, resolved: string, lang: Lang): string {
  const split = (text: string) => text.split(/[,،]/).map((part) => part.trim()).filter(Boolean);
  const lower = place.toLowerCase();
  const inLanguage = (part: string) => {
    const script = scriptOf(part);
    return script === null || script === lang;
  };
  const mine = (part: string) => {
    const p = part.toLowerCase();
    return p === lower || p.includes(lower) || lower.includes(p);
  };
  // The sheet speaks one language: a part the geocoder could not answer in this language is left
  // out rather than shown in the other script. The rider's own place name is the exception, because
  // it is the name they picked and it does not get translated.
  const resolvedRest = split(resolved).filter((part) => !mine(part) && inLanguage(part));
  const storedRest = split(stored).slice(1).filter(inLanguage);
  const parts = resolvedRest.length ? resolvedRest : storedRest;
  return formatAddress([place ? isolate(place) : '', ...parts].filter(Boolean).join(', '), lang);
}

/** The language the rider wrote their own place name in, when it is not the interface language. */
export function placeLanguage(text: string, lang: Lang): Lang | null {
  const place = text.split(/[,،]/)[0]?.trim() ?? '';
  const script = scriptOf(place);
  return script && script !== lang ? script : null;
}

/** A geocoder can answer the same part twice; a row that reads القاهرة, القاهرة looks like a bug. */
export function dedupeParts(text: string, lang: Lang): string {
  const seen = new Set<string>();
  const parts = text
    .split(/[,،]/)
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((part) => {
      const key = part.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  return parts.join(lang === 'ar' ? '، ' : ', ');
}

function hasLettersIn(text: string, lang: Lang): boolean {
  return (lang === 'ar' ? /[\u0600-\u06FF]/ : /[A-Za-z]/).test(text);
}

/**
 * The one rule every surface uses to print one end of a route.
 *
 * <p>A stored label is the rider's own words, so it is worth showing - but only when it is written in
 * the interface language. A stored label in the other script, or one that carries no letters at all
 * (a postcode), is not something this interface can print, so the geocoder's answer in the interface
 * language carries that end. When the stored label is usable, the geocoder still contributes the
 * parts it answered in this language: a stored label is never a reason to throw the geocode away.</p>
 */
/** Which end of a route is being printed. The two ends are not the same kind of thing. */
export type AddressRole = 'pickup' | 'destination';

export function resolveEndText(
  stored: string | null | undefined,
  geocoded: string | null | undefined,
  lang: Lang,
  role: AddressRole = 'pickup',
): string {
  const text = (stored ?? '').trim();
  const geo = (geocoded ?? '').trim();
  const usable = !!text && /[A-Za-z\u0600-\u06FF]/.test(text) && (languageOf(text) === lang || languageOf(text) === null);
  const fromGeo = geo ? dedupeParts(cleanLabel(geo, lang) || geo, lang) : '';
  const place = firstPart(text);
  if (usable) {
    const composed = geo ? composeAddress(place, text, geo, lang) : '';
    return dedupeParts(composed || text, lang);
  }
  if (fromGeo) {
    // A pickup is whatever the device produced, so it follows the interface language. A destination
    // is a place a person chose, and the name they chose is the address however it is written - it is
    // never thrown away for being in the other script. The geocoded parts still follow in the
    // interface language, so nothing is dressed up as something it is not.
    const chosen = role === 'destination' && place && /[A-Za-z\u0600-\u06FF]/.test(place) && languageOf(place) !== lang;
    if (chosen) return dedupeParts([isolate(place), fromGeo].join(lang === 'ar' ? '، ' : ', '), lang);
    return fromGeo;
  }
  const cleaned = cleanLabel(text, lang) ?? '';
  return dedupeParts(hasLettersIn(cleaned, lang) ? cleaned : text, lang);
}

/**
 * Both ends of one route, resolved by the same rule.
 *
 * <p>The two ends must never print the same string when the geocoder says the places differ: a sheet
 * that shows one address twice is worse than one that shows a coarser address, because the driver
 * cannot tell which end is which. When the stored labels collapse onto the same text, the second end
 * takes the geocoder's own answer instead.</p>
 */
export function resolveRouteEnds(
  fromStored: string | null | undefined,
  fromGeocoded: string | null | undefined,
  toStored: string | null | undefined,
  toGeocoded: string | null | undefined,
  lang: Lang,
): { from: string; to: string } {
  const from = resolveEndText(fromStored, fromGeocoded, lang, 'pickup');
  let to = resolveEndText(toStored, toGeocoded, lang, 'destination');
  if (from && from === to) {
    const geoTo = (toGeocoded ?? '').trim();
    const onlyGeo = geoTo ? dedupeParts(cleanLabel(geoTo, lang) || geoTo, lang) : '';
    if (onlyGeo && onlyGeo !== from) to = onlyGeo;
  }
  return { from, to };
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
      if (hit) return hit.displayName || hit.name || '';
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
