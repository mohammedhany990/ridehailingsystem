import { Pipe, PipeTransform, inject } from '@angular/core';
import { I18nService } from '../core/i18n.service';

/** Numbers keep Latin digits in both languages; only the surrounding words are translated. */
@Pipe({ name: 'lnum', standalone: true, pure: false })
export class LNumPipe implements PipeTransform {
  private i18n = inject(I18nService);

  transform(value: number | string | null | undefined, digits = '1.0-0'): string {
    if (value === null || value === undefined || value === '') return '';
    const n = typeof value === 'number' ? value : Number(value);
    if (Number.isNaN(n)) return '';
    const [, min = '0', max = min] = digits.split(/[.-]/);
    const locale = this.i18n.lang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US';
    return new Intl.NumberFormat(locale, {
      minimumFractionDigits: Number(min),
      maximumFractionDigits: Number(max),
    }).format(n);
  }
}
