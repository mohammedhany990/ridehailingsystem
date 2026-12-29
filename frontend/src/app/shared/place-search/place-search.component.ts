import { Component, ElementRef, OnDestroy, ViewChild, inject, input, output, signal } from '@angular/core';
import { PlaceResult } from '../../core/models';
import { Bias, PlaceService } from '../../core/place.service';
import { TPipe } from '../t.pipe';

/** Type a word, suggestions appear under the box as you type, pick one. */
@Component({
  selector: 'app-place-search',
  standalone: true,
  imports: [TPipe],
  template: `
    <div class="ps">
      <div class="row">
        <svg class="icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
        <input
          #box
          [id]="inputId()"
          type="text"
          role="combobox"
          aria-autocomplete="list"
          [attr.aria-expanded]="results().length > 0"
          [attr.aria-controls]="inputId() + '-list'"
          [attr.aria-activedescendant]="active() >= 0 ? inputId() + '-opt-' + active() : null"
          [placeholder]="placeholder() | t"
          [value]="query()"
          (input)="onInput($event)"
          (keydown)="onKey($event)"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          enterkeyhint="search"
        />
        @if (query()) {
          <button type="button" class="clear" (click)="clear()" [attr.aria-label]="'aria.clear' | t">×</button>
        }
      </div>
      @if (results().length) {
        <ul class="list" role="listbox" [id]="inputId() + '-list'" data-testid="place-suggestions">
          @for (place of results(); track $index) {
            <li role="option" [id]="inputId() + '-opt-' + $index" [attr.aria-selected]="$index === active()">
              <button type="button" class="opt search-result" [class.on]="$index === active()" (mousedown)="$event.preventDefault()" (click)="pick(place)">
                <svg class="pin" viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5Z"/></svg>
                <span class="txt"><strong>{{ place.name }}</strong><span>{{ place.displayName }}</span></span>
              </button>
            </li>
          }
        </ul>
      } @else if (searching()) {
        <p class="status">{{ 'home.searching' | t }}</p>
      } @else if (failed()) {
        <p class="status err" role="alert">{{ 'home.searchFailed' | t }}</p>
      } @else if (tried() && query().trim().length >= 2) {
        <p class="status">{{ 'home.noResults' | t }}</p>
      }
    </div>
  `,
  styles: `
    :host { display: block; }
    .ps { background: var(--bg-elev); border: 1px solid var(--field-line); border-radius: var(--radius-lg); box-shadow: var(--shadow-md); overflow: hidden; }
    .row { display: flex; align-items: center; gap: 8px; padding-inline: 14px 6px; }
    .icon { color: var(--text-dim); flex: none; }
    input { flex: 1; min-width: 0; padding: 13px 4px; border: none; background: transparent; color: var(--text); font-size: 15px; min-height: 46px; }
    input:focus { outline: none; }
    .row:focus-within { box-shadow: inset 0 0 0 2px var(--brand); border-radius: var(--radius-lg); }
    .clear { flex: none; width: 36px; height: 36px; border: none; border-radius: 50%; background: transparent; color: var(--text-dim); font-size: 22px; line-height: 1; cursor: pointer; }
    .list { list-style: none; margin: 0; padding: 0; max-height: min(260px, 38vh); overflow-y: auto; border-top: 1px solid var(--line); }
    .opt { display: flex; align-items: center; gap: 10px; width: 100%; padding: 11px 16px; border: none; background: transparent; color: var(--text); text-align: start; cursor: pointer; border-bottom: 1px solid var(--line); min-height: 48px; }
    li:last-child .opt { border-bottom: none; }
    .opt:hover, .opt.on, .opt:focus-visible { background: var(--brand-soft); }
    .pin { flex: none; color: var(--brand-strong); }
    .txt { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .txt strong { font-size: 14px; font-weight: 600; }
    .txt span { font-size: 12px; color: var(--text-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .status { margin: 0; padding: 11px 16px; font-size: 13px; color: var(--text-dim); border-top: 1px solid var(--line); }
    .status.err { color: var(--danger); }
  `,
})
export class PlaceSearchComponent implements OnDestroy {
  readonly inputId = input('place-search');
  readonly placeholder = input('home.searchDestination');
  readonly bias = input<Bias | null>(null);
  readonly picked = output<PlaceResult>();
  readonly edited = output<void>();

  @ViewChild('box', { static: true }) box!: ElementRef<HTMLInputElement>;

  private places = inject(PlaceService);
  readonly query = signal('');
  readonly results = signal<PlaceResult[]>([]);
  readonly searching = signal(false);
  readonly tried = signal(false);
  readonly failed = signal(false);
  readonly active = signal(-1);
  private timer?: ReturnType<typeof setTimeout>;
  private seq = 0;

  focus(): void {
    this.box.nativeElement.focus();
  }

  reset(): void {
    this.seq++;
    clearTimeout(this.timer);
    this.query.set('');
    this.results.set([]);
    this.searching.set(false);
    this.tried.set(false);
    this.failed.set(false);
    this.active.set(-1);
  }

  clear(): void {
    this.reset();
    this.edited.emit();
    this.focus();
  }

  onInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.query.set(value);
    this.edited.emit();
    this.failed.set(false);
    this.active.set(-1);
    clearTimeout(this.timer);
    const q = value.trim();
    if (q.length < 2) {
      this.seq++;
      this.searching.set(false);
      this.tried.set(false);
      this.results.set([]);
      return;
    }
    this.searching.set(true);
    this.timer = setTimeout(() => void this.run(q), 250);
  }

  onKey(e: KeyboardEvent): void {
    const n = this.results().length;
    if (e.key === 'ArrowDown' && n) {
      e.preventDefault();
      this.active.set((this.active() + 1) % n);
    } else if (e.key === 'ArrowUp' && n) {
      e.preventDefault();
      this.active.set(this.active() <= 0 ? n - 1 : this.active() - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (n) this.pick(this.results()[this.active() >= 0 ? this.active() : 0]);
      else if (this.query().trim().length >= 2) {
        clearTimeout(this.timer);
        this.searching.set(true);
        void this.run(this.query().trim());
      }
    } else if (e.key === 'Escape') {
      this.results.set([]);
      this.active.set(-1);
    }
  }

  private async run(q: string): Promise<void> {
    const my = ++this.seq;
    try {
      const found = await this.places.search(q, this.bias());
      if (my !== this.seq) return;
      this.results.set(found);
      this.failed.set(false);
    } catch {
      if (my !== this.seq) return;
      this.results.set([]);
      this.failed.set(true);
    }
    this.searching.set(false);
    this.tried.set(true);
  }

  pick(place: PlaceResult): void {
    this.seq++;
    clearTimeout(this.timer);
    this.query.set(place.name);
    this.results.set([]);
    this.searching.set(false);
    this.tried.set(false);
    this.active.set(-1);
    this.picked.emit(place);
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
  }
}
