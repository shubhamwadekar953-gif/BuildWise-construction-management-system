import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Input, NgZone, OnChanges, OnDestroy, OnInit } from '@angular/core';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import { Rec } from '../../core/models';
import { PhotoService } from '../../core/services/photo.service';

const TYPES = ['residential', 'commercial', 'industrial', 'infrastructure', 'renovation'];
/** Bundled picture for a project that has no photo of its own yet. */
export const typeImage = (type?: string): string => `types/${TYPES.includes(type ?? '') ? type : 'commercial'}`;

/** Sample pictures for things that do not look like the rest of their category. */
const SAMPLES: [RegExp, string][] = [[/\bsand\b/i, 'sand'], [/\btiles?\b/i, 'tiles'], [/\b(aac|concrete) blocks?\b/i, 'blocks'], [/\b(steel sections?|beams?|channels?)\b/i, 'steel_sections'], [/\bply(wood)?\b/i, 'plywood']];
/** Bundled picture for a material or machine, by name where one fits and by category otherwise. */
export const samplePicture = (folder: string, r: Rec): string => `${folder}/${(folder === 'materials' && SAMPLES.find(([x]) => x.test(r?.name ?? ''))?.[1]) || r?.category || 'other'}`;

/**
 * One picture, loaded when it is about to scroll into view.
 * `src` is an API path (project photo or file preview); a photo ending in "/auto" is fetched in the size it is shown at.
 * A smaller copy that is already in memory stands in until the sharp one is there.
 * `asset` a bundled picture used on its own or while there is nothing else to show.
 */
@Component({
  selector: 'app-photo', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<img *ngIf="url" [src]="shown" [alt]="alt" decoding="async" [style.object-fit]="fit" [style.object-position]="position" [class.in]="ready" (load)="ready = true" (error)="broken()"><span *ngIf="failed" class="none"><app-icon [name]="icon" [size]="26"></app-icon></span><span *ngIf="illustration" class="tag">Illustration</span><ng-content></ng-content>`,
  styles: [`:host{display:block;position:relative;overflow:hidden;background:var(--mute-soft);width:100%}img{position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity .2s}img.in{opacity:1}.none{position:absolute;inset:0;display:grid;place-items:center;color:var(--ink-3)}.tag{position:absolute;right:8px;bottom:8px;background:rgba(15,39,66,.78);color:#fff;font-size:11px;padding:1px 7px;border-radius:3px}`],
  host: { '[style.aspect-ratio]': 'ratio' },
})
export class PhotoComponent implements OnInit, OnChanges, OnDestroy {
  @Input() src: string | null = null; @Input() asset: string | null = null; @Input() alt = ''; @Input() ratio: string | null = '16 / 10'; @Input() fit = 'cover'; @Input() position = 'center'; @Input() icon = 'image'; @Input() eager = false;
  /** Says openly that a bundled picture stands in for the real project. */
  @Input() markAsset = false;
  url: string | null = null; shown: string | SafeUrl = ''; ready = false; failed = false;
  private seen = false; private gone = false; private observer?: IntersectionObserver; private sub?: Subscription;
  constructor(private photos: PhotoService, private el: ElementRef<HTMLElement>, private cdr: ChangeDetectorRef, private zone: NgZone, private sanitizer: DomSanitizer) {}
  get illustration(): boolean { return this.markAsset && this.ready && !!this.asset && this.url === this.assetUrl; }
  private get assetUrl(): string { return `assets/photos/${this.asset}.webp`; }

  ngOnInit(): void {
    if (this.eager || !('IntersectionObserver' in window)) { this.show(); return; }
    this.zone.runOutsideAngular(() => {
      this.observer = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { this.observer?.disconnect(); this.zone.run(() => this.show()); } }, { rootMargin: '250px' });
      this.observer.observe(this.el.nativeElement);
    });
  }
  ngOnChanges(): void { if (this.seen) this.show(); }
  ngOnDestroy(): void { this.gone = true; this.observer?.disconnect(); this.sub?.unsubscribe(); }
  broken(): void { const asset = this.asset ? this.assetUrl : null; if (asset && this.url !== asset) this.set(asset); else { this.url = null; this.failed = true; } this.cdr.markForCheck(); }

  private show(): void {
    this.seen = true; this.sub?.unsubscribe();
    if (!this.src) { this.set(this.asset ? this.assetUrl : null); return; }
    const path = this.sized(this.src); const thumb = path.replace(/^(photos\/\w+)\/(medium|image)$/, '$1/thumb');
    const small = thumb !== path && !this.photos.ready(path) ? this.photos.ready(thumb) : null;
    if (small) this.set(small);
    this.sub = this.photos.url(path).subscribe({ next: (u) => (small ? this.sharpen(u) : this.set(u)), error: () => this.set(this.asset ? this.assetUrl : null) });
  }
  private sized(src: string): string {
    if (!src.endsWith('/auto')) return src;
    const pixels = this.el.nativeElement.clientWidth * Math.min(2, window.devicePixelRatio || 1);
    return src.replace(/auto$/, pixels && pixels <= 640 ? 'thumb' : pixels <= 1400 ? 'medium' : 'image');
  }
  /** Decoded first, so the change from the small to the sharp picture does not flash. */
  private sharpen(url: string): void {
    const img = new Image(); img.src = url; const src = this.src;
    void img.decode().catch(() => undefined).then(() => { if (this.gone || src !== this.src) return; const shown = this.ready; this.set(url); this.ready = shown; });
  }
  private set(url: string | null): void { if (url !== this.url) this.ready = false; this.url = url; this.failed = !url;
    // Angular 14 strips blob addresses. These are made by PhotoService from our own API and only used in <img>, where nothing can run.
    this.shown = url?.startsWith('blob:') ? this.sanitizer.bypassSecurityTrustUrl(url) : url ?? ''; this.cdr.markForCheck(); }
}

/** Cover of a project, or an honest stand-in for its type. */
@Component({ selector: 'app-cover', changeDetection: ChangeDetectionStrategy.OnPush, template: `<app-photo [src]="project?.coverPhoto ? 'photos/' + project.coverPhoto + '/' + size : null" [asset]="stand" [markAsset]="mark" [ratio]="ratio" [eager]="eager" [alt]="project?.coverPhoto ? 'Photo of ' + project?.name : ''"><ng-content></ng-content></app-photo>`, styles: [':host{display:block}app-photo{height:100%}'] })
export class CoverComponent { @Input() project: Rec; @Input() size: 'thumb' | 'auto' = 'thumb'; @Input() ratio: string | null = '16 / 10'; @Input() eager = false; @Input() mark = true; get stand(): string { return typeImage(this.project?.type); } }

/** Picture card of a project for dashboards and the project list. */
@Component({
  selector: 'app-project-card', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<a class="card" [routerLink]="['/projects', p._id]"><app-cover [project]="p"></app-cover>
    <div class="b"><div class="spread"><span class="small muted">{{ p.type | humanize }}</span><app-status [value]="p.status"></app-status></div><h3>{{ p.name }}</h3>
      <p class="small muted loc truncate"><app-icon name="place" [size]="15"></app-icon><span class="truncate">{{ where }}</span></p><app-progress [value]="p.progress" [label]="'Progress of ' + p.name"></app-progress>
      <dl class="facts"><ng-container *ngIf="p.manager?.name"><dt>Manager</dt><dd>{{ p.manager.name }}</dd></ng-container><dt>{{ p.status === 'completed' ? 'Completed' : 'Expected finish' }}</dt><dd>{{ (p.actualEndDate || p.endDate) | day }}</dd><ng-container *ngIf="p.contractValue"><dt>Contract value</dt><dd>{{ p.contractValue | money: true }}</dd></ng-container></dl></div></a>`,
  styles: [':host{display:block;min-width:0}.card{display:block;height:100%;color:var(--ink);overflow:hidden}.card:hover{border-color:var(--line-strong);text-decoration:none;box-shadow:0 2px 10px rgba(15,39,66,.1)}.card:hover h3{color:var(--brand)}.b{display:grid;gap:8px;padding:12px 14px 14px}h3{font-size:15px}.loc{display:flex;gap:4px;align-items:center;margin-top:-5px}'],
})
export class ProjectCardComponent { @Input('project') p: Rec; get where(): string { return [this.p.address, this.p.city].filter(Boolean).join(', ') || 'No location set'; } }
