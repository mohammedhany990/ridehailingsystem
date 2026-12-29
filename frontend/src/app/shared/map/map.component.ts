import {
  AfterViewInit, Component, ElementRef, EventEmitter, NgZone, OnDestroy, Output, ViewChild, inject,
} from '@angular/core';
import * as L from 'leaflet';
import { ThemeService } from '../../core/theme.service';
import { TPipe } from '../t.pipe';

const CAIRO: L.LatLngExpression = [30.0444, 31.2357];

@Component({
  selector: 'app-map',
  standalone: true,
  imports: [TPipe],
  template: '<div #host class="map-host" role="application" [attr.aria-label]="\'aria.map\' | t"></div>',
  styles: `
    .map-host { position: absolute; inset: 0; z-index: 1; background: var(--bg-card); }
    :host { display: block; position: absolute; inset: 0; }
  `,
})
export class MapComponent implements AfterViewInit, OnDestroy {
  @ViewChild('host', { static: true }) host!: ElementRef<HTMLDivElement>;
  @Output() tapped = new EventEmitter<{ lat: number; lng: number }>();
  @Output() driverMoved = new EventEmitter<{ lat: number; lng: number }>();
  @Output() pickupMoved = new EventEmitter<{ lat: number; lng: number }>();

  private theme = inject(ThemeService);
  private zone = inject(NgZone);

  private map!: L.Map;
  private tileLayer!: L.TileLayer;
  private pickupMarker?: L.Marker;
  private dropoffMarker?: L.Marker;
  private driverMarker?: L.Marker;
  private routeLine?: L.Polyline;
  private trailLine?: L.Polyline;
  private meMarker?: L.CircleMarker;
  private meAccuracy?: L.Circle;
  private themeSub?: ReturnType<typeof setInterval>;
  private lastTheme = '';
  private resizeObs?: ResizeObserver;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private destroyed = false;

  private resize(): void {
    if (!this.destroyed) this.map?.invalidateSize();
  }

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      this.map = L.map(this.host.nativeElement, {
        center: CAIRO,
        zoom: 13,
        zoomControl: false,
        attributionControl: true,
      });
      this.setTiles();
      this.map.on('click', (e: L.LeafletMouseEvent) => {
        this.tapped.emit({ lat: e.latlng.lat, lng: e.latlng.lng });
      });
      L.control.zoom({ position: 'bottomleft' }).addTo(this.map);
    });
    // The container can be laid out after Leaflet measured it (then only a patch of tiles loads): re-measure on any size change.
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObs = new ResizeObserver(() => this.resize());
      this.resizeObs.observe(this.host.nativeElement);
    }
    this.timers.push(setTimeout(() => this.resize(), 0), setTimeout(() => this.resize(), 400));
    this.lastTheme = this.theme.theme();
    this.themeSub = setInterval(() => {
      if (this.theme.theme() !== this.lastTheme) {
        this.lastTheme = this.theme.theme();
        this.setTiles();
      }
    }, 400);
  }

  private tileProviders(): { url: string; attribution: string; subdomains?: string }[] {
    const osm = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
    return [
        { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: osm },
        { url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png', subdomains: 'abcd', attribution: osm + ' &copy; CARTO' },
        { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', attribution: osm + ' &copy; Esri' },
      ];
  }

  private provider = 0;

  /** Use the next tile provider when the current one is blocked or failing, so the map is never left blank. */
  private setTiles(provider = 0): void {
    const list = this.tileProviders();
    this.provider = provider % list.length;
    const cfg = list[this.provider];
    if (this.tileLayer) this.tileLayer.remove();
    let loaded = 0;
    let failed = 0;
    this.tileLayer = L.tileLayer(cfg.url, {
      maxZoom: 19,
      subdomains: cfg.subdomains ?? 'abc',
      attribution: cfg.attribution,
      updateWhenIdle: false,
      keepBuffer: 4,
    });
    this.tileLayer.on('tileload', () => { loaded++; });
    this.tileLayer.on('tileerror', (e: L.TileErrorEvent) => {
      failed++;
      const tile = e.tile as HTMLImageElement;
      const tries = Number(tile.dataset['retry'] ?? 0);
      if (tries < 2) {
        tile.dataset['retry'] = String(tries + 1);
        const src = tile.src.split('#')[0];
        setTimeout(() => { tile.src = src + '#r' + (tries + 1); }, 800 * (tries + 1));
      }
      if (failed >= 6 && loaded === 0 && this.provider < list.length - 1) {
        this.setTiles(this.provider + 1);
      }
    });
    this.tileLayer.addTo(this.map);
  }

  private pinIcon(kind: 'pickup' | 'dropoff'): L.DivIcon {
    const color = kind === 'pickup' ? '#22d3a7' : '#ff5d73';
    return L.divIcon({
      className: '',
      html: `<div style="width:18px;height:18px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${color};border:3px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,.4)"></div>`,
      iconSize: [18, 18],
      iconAnchor: [9, 16],
    });
  }

  private carIcon(): L.DivIcon {
    return L.divIcon({
      className: '',
      html: `<div style="width:38px;height:38px;border-radius:50%;background:#4f7cff;border:3px solid #fff;box-shadow:0 6px 18px rgba(0,0,0,.45);display:grid;place-items:center">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="#fff"><path d="M5 11l1.5-4.5A2 2 0 0 1 8.4 5h7.2a2 2 0 0 1 1.9 1.5L19 11m-14 0h14a2 2 0 0 1 2 2v4h-2.2m-13.6 0H3v-4a2 2 0 0 1 2-2Zm.2 6a1.8 1.8 0 1 0 0-.01ZM18.8 17a1.8 1.8 0 1 0 0-.01Z"/></svg>
      </div>`,
      iconSize: [38, 38],
      iconAnchor: [19, 19],
    });
  }

  showMe(lat: number, lng: number, accuracyM?: number): void {
    if (this.meMarker) this.meMarker.setLatLng([lat, lng]);
    else this.meMarker = L.circleMarker([lat, lng], { radius: 8, color: '#fff', weight: 3, fillColor: '#4f7cff', fillOpacity: 1 }).addTo(this.map);
    this.meAccuracy?.remove();
    this.meAccuracy = undefined;
    if (accuracyM && accuracyM > 30) {
      this.meAccuracy = L.circle([lat, lng], { radius: accuracyM, color: '#4f7cff', weight: 1, fillColor: '#4f7cff', fillOpacity: 0.12, interactive: false }).addTo(this.map);
      this.map.flyToBounds(this.meAccuracy.getBounds().pad(0.2), { duration: 0.8, maxZoom: 17 });
    } else {
      this.map.flyTo([lat, lng], Math.max(this.map.getZoom(), 16), { duration: 0.8 });
    }
  }

  centerOn(lat: number, lng: number, zoom = 16): void {
    this.resize();
    this.map.flyTo([lat, lng], Math.max(this.map.getZoom(), zoom), { duration: 0.6 });
  }

  clearMe(): void {
    this.meMarker?.remove();
    this.meMarker = undefined;
    this.clearAccuracy();
  }

  /** Accuracy circle for an approximate fix; does not move any pin. */
  showAccuracy(lat: number, lng: number, accuracyM: number): void {
    this.meAccuracy?.remove();
    this.meAccuracy = L.circle([lat, lng], { radius: accuracyM, color: '#4f7cff', weight: 1, fillColor: '#4f7cff', fillOpacity: 0.12, interactive: false }).addTo(this.map);
    this.map.flyToBounds(this.meAccuracy.getBounds().pad(0.2), { duration: 0.8, maxZoom: 17 });
  }

  clearAccuracy(): void {
    this.meAccuracy?.remove();
    this.meAccuracy = undefined;
  }

  /**
   * A map must never be asked to draw a point it does not have: leaflet throws "Invalid LatLng object"
   * on an undefined coordinate, and the callers reach here from a poll that can answer before the
   * position exists. The check belongs here, where the marker is built, so no caller has to remember it.
   */
  private drawable(lat: number, lng: number): boolean {
    return Number.isFinite(lat) && Number.isFinite(lng);
  }

  setPickup(lat: number, lng: number): void {
    if (!this.drawable(lat, lng)) return;
    if (this.pickupMarker) this.pickupMarker.setLatLng([lat, lng]);
    else {
      this.pickupMarker = L.marker([lat, lng], { icon: this.pinIcon('pickup'), draggable: true }).addTo(this.map);
      this.pickupMarker.on('dragend', () => {
        const ll = this.pickupMarker!.getLatLng();
        this.pickupMoved.emit({ lat: ll.lat, lng: ll.lng });
      });
    }
  }

  clearDropoff(): void {
    this.dropoffMarker?.remove();
    this.dropoffMarker = undefined;
  }

  clearPickup(): void {
    this.pickupMarker?.remove();
    this.pickupMarker = undefined;
  }

  setDropoff(lat: number, lng: number): void {
    if (!this.drawable(lat, lng)) return;
    if (this.dropoffMarker) this.dropoffMarker.setLatLng([lat, lng]);
    else this.dropoffMarker = L.marker([lat, lng], { icon: this.pinIcon('dropoff') }).addTo(this.map);
  }

  setDriver(lat: number, lng: number, draggable = false): void {
    if (!this.drawable(lat, lng)) return;
    if (this.driverMarker) {
      this.driverMarker.setLatLng([lat, lng]);
      if (draggable) this.driverMarker.dragging?.enable();
      else this.driverMarker.dragging?.disable();
    } else {
      this.driverMarker = L.marker([lat, lng], { icon: this.carIcon(), zIndexOffset: 500, draggable }).addTo(this.map);
      this.driverMarker.on('dragend', () => {
        const ll = this.driverMarker!.getLatLng();
        this.driverMoved.emit({ lat: ll.lat, lng: ll.lng });
      });
    }
  }

  clearDriver(): void {
    this.driverMarker?.remove();
    this.driverMarker = undefined;
  }

  private approachLine?: L.Polyline;

  drawApproach(coords: [number, number][] | null): void {
    this.approachLine?.remove();
    this.approachLine = undefined;
    if (!coords?.length) return;
    this.approachLine = L.polyline(coords.map(([lng, lat]) => [lat, lng] as [number, number]), {
      color: '#22d3a7', weight: 5, opacity: 0.95, dashArray: '2 10', lineCap: 'round', lineJoin: 'round',
    }).addTo(this.map);
  }

  private altLines: L.Polyline[] = [];

  drawAlternatives(routes: ([number, number][] | null)[]): void {
    this.altLines.forEach((l) => l.remove());
    this.altLines = [];
    for (const coords of routes) {
      if (!coords?.length) continue;
      this.altLines.push(L.polyline(coords.map(([lng, lat]) => [lat, lng] as [number, number]), {
        color: '#4f7cff', weight: 5, opacity: 0.35, lineCap: 'round', lineJoin: 'round',
      }).addTo(this.map));
    }
    this.routeLine?.bringToFront();
  }

  drawRoute(coords: [number, number][] | null): void {
    this.routeLine?.remove();
    this.routeLine = undefined;
    if (!coords?.length) this.drawAlternatives([]);
    if (!coords?.length) return;
    const latlngs = coords
      .filter(([lng, lat]) => this.drawable(lat, lng))
      .map(([lng, lat]) => [lat, lng] as [number, number]);
    if (!latlngs.length) return;
    this.routeLine = L.polyline(latlngs, {
      color: '#4f7cff', weight: 5, opacity: 0.9, lineCap: 'round', lineJoin: 'round',
    }).addTo(this.map);
    this.routeLine.bringToFront();
  }

  drawTrail(points: { lat: number; lng: number }[], progress = 1): void {
    this.trailLine?.remove();
    this.trailLine = undefined;
    if (!points.length) return;
    const upto = Math.max(1, Math.ceil(points.length * progress));
    const latlngs = points.slice(0, upto)
      .filter((p) => this.drawable(p.lat, p.lng))
      .map((p) => [p.lat, p.lng] as [number, number]);
    if (!latlngs.length) return;
    this.trailLine = L.polyline(latlngs, {
      color: '#22d3a7', weight: 4, opacity: 0.85, dashArray: '1 8', lineCap: 'round',
    }).addTo(this.map);
  }

  fitAll(sheetFraction = 0): void {
    const layers: L.LatLng[] = [];
    for (const m of [this.pickupMarker, this.dropoffMarker, this.driverMarker]) {
      if (m) layers.push(m.getLatLng());
    }
    if (this.routeLine) layers.push(...(this.routeLine.getLatLngs() as L.LatLng[]));
    if (!layers.length) return;
    const h = this.map.getSize().y;
    this.map.flyToBounds(L.latLngBounds(layers), {
      duration: 0.6,
      maxZoom: 17,
      paddingTopLeft: [40, 110],
      paddingBottomRight: [40, Math.round(h * sheetFraction) + 40],
    });
  }

  invalidate(): void {
    this.map?.invalidateSize();
  }

  ngOnDestroy(): void {
    if (this.themeSub) clearInterval(this.themeSub);
    this.destroyed = true;
    this.timers.forEach(clearTimeout);
    this.resizeObs?.disconnect();
    this.map?.remove();
  }
}
