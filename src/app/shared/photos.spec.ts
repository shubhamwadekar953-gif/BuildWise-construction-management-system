import { DataCacheService } from '../core/services/data-cache.service';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { RouterTestingModule } from '@angular/router/testing';
import { Stats } from '../core/models';
import { AuthService } from '../core/services/auth.service';
import { PhotoService } from '../core/services/photo.service';
import { GalleryComponent, LightboxComponent } from './components/gallery.components';
import { ListInsightComponent, RecordCardsComponent } from './components/list.components';
import { PhotoComponent, samplePicture, typeImage } from './components/photo.components';
import { TrailComponent } from './components/record.components';
import { ResourceConfig } from './resource-config';
import { SharedModule } from './shared.module';

const photo = (id: string, takenOn: string, stage = 'structure', extra = {}): any => ({ _id: id, project: { _id: 'p1', name: 'Tower' }, stage, caption: `Photo ${id}`, takenOn, shared: false, canManage: false, ...extra });
const text = (f: ComponentFixture<unknown>): string => (f.nativeElement as HTMLElement).textContent ?? '';

describe('photos and list summaries', () => {
  let http: HttpTestingController; let data: any;
  beforeEach(() => {
    data = { items: [photo('a', '2026-03-10T00:00:00Z'), photo('b', '2026-02-10T00:00:00Z')], index: 0 };
    TestBed.configureTestingModule({
      imports: [SharedModule, HttpClientTestingModule, RouterTestingModule, NoopAnimationsModule, MatSnackBarModule],
      providers: [{ provide: MAT_DIALOG_DATA, useFactory: () => data }, { provide: MatDialogRef, useValue: { close: () => undefined } }],
    });
    http = TestBed.inject(HttpTestingController); spyOn(TestBed.inject(AuthService), 'can').and.returnValue(true);
  });

  it('shows an API photo from memory and keeps the address usable', () => {
    const f = TestBed.createComponent(PhotoComponent); f.componentInstance.src = 'photos/a/thumb'; f.componentInstance.eager = true; f.detectChanges();
    http.expectOne((r) => r.url.endsWith('/photos/a/thumb')).flush(new Blob(['x'], { type: 'image/webp' })); f.detectChanges();
    const src = (f.nativeElement as HTMLElement).querySelector('img')!.getAttribute('src')!;
    expect(src).toMatch(/^blob:/); // Angular would write "unsafe:blob:…" and show nothing
  });
  it('does not keep a picture that arrives after sign-out', () => {
    const photos = TestBed.inject(PhotoService);
    TestBed.inject(AuthService).loadUser().subscribe(); http.expectOne((r) => r.url.endsWith('/auth/me')).flush({ _id: 'u1', permissions: [], company: { _id: 'c1' }, role: {} });
    photos.url('photos/a/thumb').subscribe(); TestBed.inject(AuthService).clear();
    http.expectOne((r) => r.url.endsWith('/photos/a/thumb')).flush(new Blob(['x']));
    expect(photos.ready('photos/a/thumb')).toBeNull();
    photos.url('photos/a/thumb').subscribe(); http.expectOne((r) => r.url.endsWith('/photos/a/thumb')).flush(new Blob(['y']));
    expect(photos.ready('photos/a/thumb')).toMatch(/^blob:/);
  });
  it('falls back to a bundled picture, then to an icon', () => {
    const f = TestBed.createComponent(PhotoComponent); f.componentInstance.src = 'photos/gone/thumb'; f.componentInstance.asset = 'types/commercial'; f.componentInstance.eager = true; f.detectChanges();
    http.expectOne((r) => r.url.endsWith('/photos/gone/thumb')).flush(new Blob(), { status: 404, statusText: 'Not Found' }); f.detectChanges();
    expect(f.componentInstance.url).toBe('assets/photos/types/commercial.webp');
    f.componentInstance.broken(); f.detectChanges();
    expect(f.nativeElement.querySelector('img')).toBeNull(); expect(f.nativeElement.querySelector('.none')).not.toBeNull();
  });
  it('picks sample pictures that match the record', () => {
    expect(samplePicture('materials', { name: 'River sand', category: 'aggregates' })).toBe('materials/sand');
    expect(samplePicture('materials', { name: 'Vitrified tile 800 x 800', category: 'finishes' })).toBe('materials/tiles');
    expect(samplePicture('materials', { name: 'TMT bar 12 mm', category: 'steel' })).toBe('materials/steel');
    expect(samplePicture('equipment', { name: 'Sand washer' })).toBe('equipment/other');
    expect(typeImage('industrial')).toBe('types/industrial'); expect(typeImage('unknown')).toBe('types/commercial');
  });
  it('steps through the viewer and stops at both ends', () => {
    const f = TestBed.createComponent(LightboxComponent); f.detectChanges(); const c = f.componentInstance;
    c.go(-1); expect(c.index).toBe(0); expect(f.nativeElement.querySelector('.prev')).toBeNull();
    c.key(new KeyboardEvent('keydown', { key: 'ArrowRight' })); expect(c.index).toBe(1); c.go(1); expect(c.index).toBe(1);
    expect(f.nativeElement.querySelector('.acts')).withContext('no editing without the right to').toBeNull();
  });
  it('groups the gallery by month only when months hold enough photos', () => {
    const show = (items: any[]) => { const f = TestBed.createComponent(GalleryComponent); f.componentInstance.ngOnChanges(); f.detectChanges(); http.expectOne((r) => r.url.endsWith('/photos')).flush({ items, total: items.length, page: 1, pages: 1, pageSize: 36, stages: [], canAdd: false }); return f.componentInstance.groups; };
    expect(show(['a', 'b', 'c', 'd'].map((x) => photo(x, '2026-03-10T00:00:00Z'))).map((g) => g.label)).toEqual(['March 2026']);
    TestBed.inject(DataCacheService).clear(); // the same question again within 20 seconds would be answered from memory
    expect(show(data.items).map((g) => g.label)).toEqual(['']);
  });
  it('shows every workflow step, also the empty ones, and filters when one is chosen', () => {
    const f = TestBed.createComponent(ListInsightComponent); const picked: any[] = []; f.componentInstance.pick.subscribe((x) => picked.push(x));
    f.componentInstance.config = { key: 'x', title: 'X', insight: { pipeline: ['draft', 'approved'] } } as unknown as ResourceConfig;
    f.componentInstance.stats = { total: 2, amount: null, byStatus: [{ status: 'approved', count: 2, amount: 0 }] } as unknown as Stats;
    f.componentInstance.ngOnChanges(); f.detectChanges();
    const steps = f.nativeElement.querySelectorAll('.pipe button'); expect(steps.length).toBe(2); expect(steps[0].textContent).toContain('0');
    steps[1].click(); expect(picked).toEqual([{ status: 'approved' }]);
  });
  it('renders person cards that link to the record', () => {
    const f = TestBed.createComponent(RecordCardsComponent);
    f.componentInstance.config = { key: 'clients', title: 'Clients', titleKey: 'name', cards: { layout: 'person', facts: [{ key: 'city', label: 'City' }] } } as unknown as ResourceConfig;
    f.componentInstance.rows = [{ _id: 'c1', name: 'Greenfield', city: 'Pune' }]; f.componentInstance.ngOnChanges(); f.detectChanges();
    expect(f.nativeElement.querySelector('a').getAttribute('href')).toBe('/clients/c1'); expect(text(f)).toContain('Pune');
  });
  it('tells who decided and what still waits', () => {
    const f = TestBed.createComponent(TrailComponent);
    f.componentInstance.record = { status: 'pending_approval', createdAt: '2026-01-01T00:00:00Z', createdBy: { name: 'Asha' }, workflowLog: [{ action: 'reject', byName: 'Ravi', at: '2026-01-02T00:00:00Z', note: 'Too high' }] }; f.detectChanges();
    expect(text(f)).toContain('Asha'); expect(text(f)).toContain('Too high'); expect(text(f)).toContain('Waiting for approval'); expect(f.nativeElement.querySelectorAll('li.bad').length).toBe(1);
  });
});
