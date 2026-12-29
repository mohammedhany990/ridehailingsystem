import { Pipe, PipeTransform, inject } from '@angular/core';
import { I18nService } from '../core/i18n.service';

export type LDateKind = 'monthYear' | 'dayMonth' | 'weekdayDay' | 'dateTime';

const OPTIONS: Record<LDateKind, Intl.DateTimeFormatOptions> = {
  monthYear: { month: 'short', year: 'numeric' },
  dayMonth: { day: 'numeric', month: 'short' },
  weekdayDay: { weekday: 'long', month: 'short', day: 'numeric' },
  dateTime: { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
};

@Pipe({ name: 'ldate', standalone: true, pure: false })
export class LDatePipe implements PipeTransform {
  private i18n = inject(I18nService);

  /** Arabic renders Latin digits app-wide; the flag is an opt-out for a context that genuinely needs Arabic-Indic. */
  transform(value: string | number | Date | null | undefined, kind: LDateKind, latinDigits = true): string {
    if (value === null || value === undefined || value === '') return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    const locale = this.i18n.lang() === 'ar'
      ? (latinDigits ? 'ar-EG-u-nu-latn' : 'ar-EG')
      : kind === 'dayMonth' ? 'en-GB' : 'en-US';
    return new Intl.DateTimeFormat(locale, OPTIONS[kind]).format(d);
  }
}
