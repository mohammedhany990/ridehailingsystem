import { Component, OnInit, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ThemeService } from './core/theme.service';
import { I18nService } from './core/i18n.service';
import { GeoService } from './core/geo.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: '<router-outlet />',
})
export class App implements OnInit {
  private theme = inject(ThemeService);
  private i18n = inject(I18nService);
  private geo = inject(GeoService);

  ngOnInit(): void {
    this.theme.apply();
    this.i18n.apply();
  }
}
