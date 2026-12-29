import { I18nService } from '../../core/i18n.service';
import { Component, inject, output, signal } from '@angular/core';
import { GeoFix, GeoPoint, SavedPoint, GeoService, describeGeo, isBrave, GOOD_ACCURACY_M } from '../../core/geo.service';
import { AddressService, AddressText } from '../../core/address.service';
import { TPipe } from '../t.pipe';

export interface ChosenLocation extends GeoPoint {
  label?: string;
  source: 'detected' | 'saved';
}

const SUSPECT_ACCURACY_M = 500;

function distKm(a: GeoPoint, b: GeoPoint): number {
  const r = Math.PI / 180;
  const x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}

type State = 'idle' | 'detecting' | 'confirm' | 'error' | 'saved' | 'hint';

/**
 * The one place that decides what "my location" means. A browser fix is only a suggestion: it is shown with the
 * name of the place it points to, and used only after the user says "yes, that is me".
 */
@Component({
  selector: 'app-location-setter',
  standalone: true,
  imports: [TPipe],
  template: `
    @if (state() !== 'idle') {
      <div class="card" role="status" data-testid="loc-card" [attr.data-state]="state()">
        @switch (state()) {
          @case ('detecting') {
            <p class="msg"><span class="spin"></span>{{ 'loc.detecting' | t }}</p>
          }
          @case ('confirm') {
            <p class="q">{{ 'loc.isThisYou' | t }}</p>
            <p class="place" data-testid="loc-place">{{ label() || coords() }}</p>
            <small class="diag" data-testid="loc-diag">{{ diag() }}</small>
            @if (suspect()) { <small class="warn" data-testid="loc-coarse">{{ 'loc.coarse' | t }}</small> }
            @if (brave) { <small class="warn">{{ 'home.locateBrave' | t }}</small> }
            @if (lastSaved(); as last) {
              <button type="button" class="last" data-testid="loc-last" (click)="useSaved(last)">{{ 'loc.useLast' | t }}: {{ last.label || 'loc.lastPlace' | t }}</button>
            }
            <div class="btns" [class.flip]="suspect()">
              <button type="button" [class.yes]="!suspect()" data-testid="loc-yes" (click)="confirm()">{{ 'loc.yes' | t }}</button>
              <button type="button" [class.yes]="suspect()" data-testid="loc-no" (click)="decline()">{{ suspect() ? ('loc.chooseMap' | t) : ('loc.no' | t) }}</button>
            </div>
          }
          @case ('error') {
            <p class="msg err">{{ errorKey() | t }}</p>
            <small class="diag" data-testid="loc-diag">{{ diag() }}</small>
            @if (brave) { <small class="warn">{{ 'home.locateBrave' | t }}</small> }
            <p class="msg">{{ 'loc.useSearch' | t }}</p>
          }
          @case ('saved') {
            <p class="q">{{ 'loc.yourLocation' | t }}</p>
            <p class="place" data-testid="loc-saved-label">{{ label() || coords() }}</p>
            <div class="btns">
              <button type="button" class="no" data-testid="loc-redetect" (click)="detect()">{{ 'loc.detectAgain' | t }}</button>
              <button type="button" class="no" data-testid="loc-change" (click)="decline()">{{ 'loc.change' | t }}</button>
            </div>
          }
          @case ('hint') {
            <p class="msg">{{ 'loc.useSearch' | t }}</p>
          }
        }
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    .card { background: var(--bg-elev); border: 1px solid var(--line); border-radius: var(--radius-md); padding: 12px 14px; box-shadow: var(--shadow-md); font-size: 13px; text-align: start; animation: pop var(--dur-med) var(--ease-out); }
    .q { margin: 0 0 2px; font-weight: 700; font-size: 13.5px; }
    .place { margin: 0 0 4px; font-size: 14px; color: var(--brand-strong); font-weight: 600; word-break: break-word; }
    .msg { margin: 0; display: flex; align-items: center; gap: 8px; color: var(--text); }
    .msg.err { color: var(--danger); margin-bottom: 4px; }
    .diag { display: block; color: var(--text-dim); font-size: 11.5px; margin-bottom: 2px; }
    .warn { display: block; color: var(--warn); font-size: 12px; margin: 2px 0; }
    .btns { display: flex; gap: 8px; margin-top: 8px; }
    .btns button { flex: 1; min-height: 44px; padding: 8px 10px; border-radius: var(--radius-sm); font-weight: 700; font-size: 13.5px; cursor: pointer; border: 1px solid var(--line); background: transparent; color: var(--text); }
    .btns.flip { flex-direction: row-reverse; }
    .last { width: 100%; min-height: 44px; margin-top: 8px; border-radius: var(--radius-sm); border: 1px dashed var(--brand); background: transparent; color: var(--brand-strong); font-weight: 700; cursor: pointer; }
    .btns .yes { background: var(--brand); border-color: var(--brand); color: #fff; }
    .spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--line); border-top-color: var(--brand); animation: spin 0.8s linear infinite; flex: none; }
    @keyframes spin { to { transform: rotate(360deg); } }
  `,
})
export class LocationSetterComponent {
  readonly chosen = output<ChosenLocation>();
  /** A fix to show on the map while the user decides (not used for anything else). */
  readonly previewed = output<GeoFix>();
  /** The user said "not me": the parent should focus the search box. */
  readonly declined = output<void>();

  private geo = inject(GeoService);
  private i18n = inject(I18nService);
  private addresses = inject(AddressService);
  private labelLang = signal<'en' | 'ar' | undefined>(undefined);

  readonly state = signal<State>('idle');
  readonly label = signal('');
  readonly diag = signal('');
  readonly errorKey = signal('home.locateFailed');
  readonly coarse = signal(false);
  readonly suspect = signal(false);
  readonly lastSaved = signal<SavedPoint | null>(null);
  readonly brave = isBrave();
  private fix: GeoFix | null = null;
  private point: GeoPoint | null = null;
  private seq = 0;

  coords(): string {
    const p = this.fix ?? this.point;
    return p ? `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}` : '';
  }

  /** Locate button: a location the user already confirmed or chose is used as is; otherwise ask the browser. */
  locate(): void {
    const saved = this.geo.saved();
    if (saved) {
      this.useSaved(saved);
    } else {
      this.detect();
    }
  }

  useSaved(saved = this.geo.saved()): void {
    if (!saved) return;
    this.point = saved;
    this.fix = null;
    this.label.set(saved.label ?? '');
    this.state.set('saved');
    this.chosen.emit({ lat: saved.lat, lng: saved.lng, label: saved.label, source: 'saved' });
    if (!saved.label) void this.fillLabel(saved);
  }

  /** The user picked a place by search or by tapping the map. */
  setChosen(p: GeoPoint, label?: string): void {
    this.point = p;
    this.fix = null;
    this.label.set(label ?? '');
    this.state.set('saved');
    if (!label) void this.fillLabel(p);
  }

  showHint(): void {
    this.state.set('hint');
  }

  hide(): void {
    this.seq++;
    this.state.set('idle');
  }

  detect(): void {
    const my = ++this.seq;
    this.state.set('detecting');
    this.label.set('');
    this.geo.bestFix().then(async (r) => {
      if (my !== this.seq) return;
      this.diag.set(describeGeo(r, (k) => this.i18n.t(k)));
      if (!r.ok) {
        this.errorKey.set(r.reason === 'denied' ? 'home.locateDenied' : r.reason === 'unavailable' ? 'home.locateUnavailable' : 'home.locateFailed');
        this.state.set('error');
        return;
      }
      this.fix = r.fix;
      this.point = null;
      this.coarse.set(r.fix.accuracy > GOOD_ACCURACY_M);
      const last = this.geo.saved();
      this.lastSaved.set(last);
      const far = !!last && distKm(last, r.fix) > 5;
      this.suspect.set(r.fix.accuracy > SUSPECT_ACCURACY_M || far);
      this.state.set('confirm');
      this.previewed.emit(r.fix);
      const found = await this.addresses.label(r.fix.lat, r.fix.lng, this.i18n.lang());
      if (my === this.seq && found) this.setLabel(found);
    });
  }

  confirm(): void {
    const f = this.fix;
    if (!f) return;
    const label = this.label() || undefined;
    this.geo.save({ lat: f.lat, lng: f.lng }, label, this.labelLang());
    this.point = { lat: f.lat, lng: f.lng };
    this.fix = null;
    this.state.set('saved');
    this.chosen.emit({ lat: f.lat, lng: f.lng, label, source: 'detected' });
  }

  decline(): void {
    this.fix = null;
    this.state.set('hint');
    this.declined.emit();
  }

  private async fillLabel(p: GeoPoint): Promise<void> {
    const found = await this.addresses.label(p.lat, p.lng, this.i18n.lang());
    if (found && this.point === p) {
      this.setLabel(found);
      this.geo.save(p, found.text, found.language);
    }
  }

  private setLabel(found: AddressText): void {
    this.label.set(found.text);
    this.labelLang.set(found.language);
  }
}
