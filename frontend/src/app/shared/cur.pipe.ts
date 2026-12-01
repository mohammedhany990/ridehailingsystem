import { Pipe, PipeTransform, inject } from '@angular/core';
import { I18nService } from '../core/i18n.service';

@Pipe({ name: 'cur', standalone: true, pure: false })
export class CurPipe implements PipeTransform {
  private i18n = inject(I18nService);

  transform(code: string | null | undefined): string {
    this.i18n.lang();
    if (!code) return '';
    return code.toUpperCase() === 'EGP' ? this.i18n.t('unit.egp') : code;
  }
}
