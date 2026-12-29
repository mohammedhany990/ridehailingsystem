import { Component, computed, inject, input } from '@angular/core';
import { I18nService } from '../../core/i18n.service';
import { TPipe } from '../../shared/t.pipe';

@Component({
  selector: 'app-admin-address',
  standalone: true,
  imports: [TPipe],
  template: `
    @if (label(); as text) {
      <span class="addr" [attr.lang]="script()" [attr.dir]="script() === 'ar' ? 'rtl' : 'ltr'">{{ text }}</span>
      @if (mismatch()) {
        <span class="tag" [attr.data-testid]="'address-tag-' + script()">{{ tagKey() | t }}</span>
      }
    } @else {
      <span class="unknown">{{ 'admin.unknownPlace' | t }}</span>
    }
  `,
  styles: [`
    :host { display: inline; }
    .addr { unicode-bidi: isolate; }
    .tag {
      display: inline-block; font-size: 10.5px; font-weight: 600; color: var(--text-faint);
      border: 1px solid var(--line); border-radius: 999px; padding: 1px 7px; margin-inline-start: 6px;
    }
    .unknown { color: var(--warn); font-style: italic; }
  `],
})
export class AdminAddressComponent {
  private i18n = inject(I18nService);

  readonly label = input<string>('');

  readonly script = computed<'ar' | 'en'>(() => (/[\u0600-\u06FF]/.test(this.label()) ? 'ar' : 'en'));
  readonly mismatch = computed(() => this.script() !== this.i18n.lang());
  readonly tagKey = computed(() => (this.script() === 'ar' ? 'admin.addressInArabic' : 'admin.addressInEnglish'));
}
