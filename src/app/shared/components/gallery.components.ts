import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, HostListener, Inject, Input, OnChanges, OnDestroy, OnInit, Output } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Subject } from 'rxjs';
import { debounceTime, filter, finalize, takeUntil } from 'rxjs/operators';
import { ApiError, PhotoPage, ProjectPhoto } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { PhotoService } from '../../core/services/photo.service';
import { SocketService } from '../../core/services/socket.service';
import { ToastService } from '../../core/services/ui.services';
import { humanize } from '../pipes/pipes';
import { DialogService } from './dialogs';

export const PHOTO_STAGES = ['design', 'before', 'foundation', 'structure', 'exterior', 'interior', 'completed'];
const LABELS: Record<string, string> = { design: 'Design', before: 'Before work', foundation: 'Foundation', structure: 'Structure', exterior: 'Exterior', interior: 'Interior', completed: 'Completed' };
export const stageLabel = (s: string): string => LABELS[s] ?? humanize(s);
const OnPush = ChangeDetectionStrategy.OnPush;

export interface LightboxData { items: ProjectPhoto[]; index: number; }
/** Full-screen viewer: arrow keys move, the panel shows where and when the photo was taken and who made it. */
@Component({
  changeDetection: OnPush,
  template: `<div class="box" *ngIf="p"><div class="pic"><app-photo [src]="'photos/' + p._id + '/image'" [alt]="p.caption || 'Project photo'" [ratio]="null" fit="contain" [eager]="true"></app-photo>
      <button *ngIf="index > 0" class="nav prev" (click)="go(-1)" aria-label="Previous photo"><app-icon name="chevron_left" [size]="30"></app-icon></button><button *ngIf="index < data.items.length - 1" class="nav next" (click)="go(1)" aria-label="Next photo"><app-icon name="chevron_right" [size]="30"></app-icon></button></div>
    <aside><button class="close" mat-dialog-close aria-label="Close"><app-icon name="close"></app-icon></button><p class="small dim num">{{ index + 1 }} of {{ data.items.length }}</p><h2 aria-live="polite">{{ p.caption || 'No caption' }}</h2>
      <dl><dt>Project</dt><dd><a [routerLink]="['/projects', p.project._id]" mat-dialog-close>{{ p.project.name }}</a></dd><dt>Stage</dt><dd>{{ label(p.stage) }}</dd><dt>Taken</dt><dd>{{ p.takenOn | day }}</dd><ng-container *ngIf="p.uploadedBy"><dt>Added by</dt><dd>{{ p.uploadedBy.name }}</dd></ng-container><ng-container *ngIf="!auth.isClient"><dt>Client portal</dt><dd>{{ p.shared ? 'Shared' : 'Not shared' }}</dd></ng-container></dl>
      <p *ngIf="p.credit" class="small dim">{{ p.credit }}</p>
      <div class="acts" *ngIf="p.canManage && !editing"><button class="btn sm" *ngIf="canCover && !p.isCover" [disabled]="busy" (click)="save({ cover: true }, 'Cover photo changed')">Use as cover</button><span *ngIf="p.isCover" class="small dim">This is the cover photo</span><button class="btn sm" [disabled]="busy" (click)="save({ shared: !p.shared }, p.shared ? 'Photo is internal now' : 'Client can see this photo')">{{ p.shared ? 'Stop sharing' : 'Share with client' }}</button><button class="btn sm" (click)="edit()">Edit details</button><button class="btn sm" [disabled]="busy" (click)="remove()">Delete</button></div>
      <form *ngIf="editing" (ngSubmit)="save({ caption: caption.trim(), stage: stage, takenOn: takenOn }, 'Photo details saved')"><label class="field"><span>Caption</span><input class="control" name="caption" [(ngModel)]="caption" maxlength="200"></label><label class="field"><span>Stage</span><select class="control" name="stage" [(ngModel)]="stage"><option *ngFor="let s of stages" [value]="s">{{ label(s) }}</option></select></label><label class="field"><span>Taken on</span><input type="date" class="control" name="takenOn" [(ngModel)]="takenOn" required></label><div class="acts"><button class="btn sm primary" [disabled]="busy || !takenOn">Save details</button><button type="button" class="btn sm" (click)="editing = false">Go back</button></div></form></aside></div>`,
  styles: [`.box{display:grid;height:100vh;height:100dvh;grid-template-columns:minmax(0,1fr) 310px}.pic{position:relative;min-height:0}.pic app-photo{height:100%;background:#0a1420}.nav,.close{border:0;background:rgba(10,20,32,.6);color:#fff;border-radius:4px;cursor:pointer;display:grid;place-items:center}.nav{position:absolute;top:calc(50% - 32px);width:44px;height:64px}.nav:hover,.close:hover{background:#1c3a5e}.prev{left:10px}.next{right:10px}aside{background:#10243b;padding:18px;overflow:auto;display:grid;gap:14px;align-content:start;position:relative}.close{position:absolute;right:12px;top:12px;width:36px;height:36px}.dim{color:#a9b9ca}h2{font-size:17px;padding-right:44px}dl{display:grid;grid-template-columns:auto 1fr;gap:6px 14px}dt{color:#a9b9ca}dd{margin:0;text-align:right}a{color:#9cc6f3}.acts{display:flex;gap:8px;flex-wrap:wrap;align-items:center}form{display:grid;gap:12px}:focus-visible{outline-color:#9cc6f3}
    @media(max-width:800px){.box{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto}aside{max-height:46vh}}`],
})
export class LightboxComponent {
  index: number; editing = false; busy = false; caption = ''; stage = ''; takenOn = ''; readonly stages = PHOTO_STAGES; readonly label = stageLabel; readonly canCover = this.auth.can('projects:update');
  constructor(@Inject(MAT_DIALOG_DATA) public data: LightboxData, private ref: MatDialogRef<LightboxComponent>, public auth: AuthService, private photos: PhotoService, private dialogs: DialogService, private toast: ToastService, private cdr: ChangeDetectorRef) { this.index = data.index; }
  get p(): ProjectPhoto { return this.data.items[this.index]!; }
  @HostListener('document:keydown', ['$event']) key(e: KeyboardEvent): void { if (this.editing) return; if (e.key === 'ArrowLeft') this.go(-1); if (e.key === 'ArrowRight') this.go(1); }
  go(step: number): void { const next = this.index + step; if (next >= 0 && next < this.data.items.length) { this.index = next; this.editing = false; } }
  edit(): void { this.caption = this.p.caption ?? ''; this.stage = this.p.stage; this.takenOn = this.p.takenOn.slice(0, 10); this.editing = true; }
  save(body: Partial<ProjectPhoto> & { cover?: true }, done: string): void {
    const photo = this.p; this.busy = true;
    this.photos.update(photo._id, body).pipe(finalize(() => { this.busy = false; this.cdr.markForCheck(); })).subscribe({ next: () => {
      const { cover, ...rest } = body; Object.assign(photo, rest); this.editing = false;
      if (cover) for (const x of this.data.items) if (x.project._id === photo.project._id) x.isCover = x === photo;
      this.toast.success(done);
    }, error: (e: ApiError) => { if (e.status === 422) this.toast.error(e.errors[0]?.message ?? e.message); } });
  }
  remove(): void {
    const photo = this.p;
    this.dialogs.confirm('Delete photo?', 'It will be removed from the gallery for everyone. This cannot be undone.', 'Delete photo', true).subscribe((ok) => ok && this.photos.remove(photo._id).subscribe(() => {
      this.toast.success('Photo deleted'); this.data.items.splice(this.data.items.indexOf(photo), 1);
      if (!this.data.items.length) this.ref.close(); else { this.index = Math.min(this.index, this.data.items.length - 1); this.cdr.markForCheck(); }
    }));
  }
}

/** Adds one or more photos to a project. */
@Component({
  changeDetection: OnPush,
  template: `<form (ngSubmit)="save()"><div class="dialog-head"><h2>Add photos</h2></div><div class="dialog-body stack">
      <app-ref-select *ngIf="!data.project" name="project" resource="projects" placeholder="Choose a project" [(ngModel)]="project"></app-ref-select>
      <label class="drop" (dragover)="$event.preventDefault()" (drop)="$event.preventDefault(); take($event.dataTransfer!.files)"><input type="file" class="sr-only" accept=".jpg,.jpeg,.png,.webp" multiple (change)="take($any($event.target).files)"><app-icon name="add_a_photo"></app-icon><span>{{ files.length ? files.length + (files.length === 1 ? ' photo chosen' : ' photos chosen') : 'Choose photos or drop them here' }}</span><span class="small muted">JPG, PNG or WebP. Location data is removed.</span></label>
      <label *ngIf="touch" class="btn cam"><input type="file" class="sr-only" accept="image/*" capture="environment" (change)="take($any($event.target).files)"><app-icon name="photo_camera"></app-icon>Take a photo now</label>
      <div class="two"><label class="field"><span class="label">Stage</span><select name="stage" class="control" [(ngModel)]="stage"><option *ngFor="let s of stages" [value]="s">{{ label(s) }}</option></select></label><label class="field"><span class="label">Taken on</span><input name="on" type="date" class="control" [(ngModel)]="takenOn" [max]="max"></label></div>
      <label class="field"><span class="label">Caption</span><input name="caption" class="control" [(ngModel)]="caption" maxlength="200" placeholder="Level 5 slab before the pour"></label><label class="check"><input type="checkbox" name="shared" [(ngModel)]="shared">Show to the client in their portal</label><p *ngIf="error" class="tone-bad" role="alert">{{ error }}</p></div>
    <div class="dialog-foot"><button type="button" class="btn" mat-dialog-close [disabled]="busy">Go back</button><button class="btn primary" [disabled]="busy || !files.length || !project || !takenOn">{{ busy ? 'Adding ' + done + ' of ' + files.length + '…' : 'Add photos' }}</button></div></form>`,
  styles: ['.drop{display:grid;justify-items:center;gap:4px;padding:22px;border:1px dashed var(--line-strong);border-radius:var(--radius);cursor:pointer;text-align:center}.drop:hover{background:var(--hover)}.drop:focus-within{outline:2px solid var(--brand)}.cam{width:100%;min-height:44px;justify-content:center;cursor:pointer}.cam:focus-within{outline:2px solid var(--brand)}.two{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(min(100%,135px),1fr))}.two .control{min-width:0;width:100%}'],
})
export class PhotoUploadDialog {
  files: File[] = []; readonly touch = window.matchMedia('(pointer: coarse)').matches; stage = 'structure'; caption = ''; shared = false; busy = false; done = 0; error = ''; project: string | null = this.data.project ?? null; readonly max = new Date().toLocaleDateString('en-CA'); takenOn = this.max; readonly stages = PHOTO_STAGES; readonly label = stageLabel;
  constructor(@Inject(MAT_DIALOG_DATA) public data: { project?: string }, private ref: MatDialogRef<PhotoUploadDialog>, private photos: PhotoService, private cdr: ChangeDetectorRef) {}
  take(list: FileList): void { this.files = Array.from(list).slice(0, 20); this.error = ''; }
  save(): void { this.busy = true; this.done = 1; this.error = ''; this.ref.disableClose = true; this.next(); }
  /** One at a time: a phone on a site connection should not send twenty photos at once. */
  private next(): void {
    this.photos.add(this.project!, this.files[0]!, { stage: this.stage, takenOn: this.takenOn, shared: String(this.shared), ...(this.caption.trim() ? { caption: this.caption.trim() } : {}) }).subscribe({
      next: () => { this.files = this.files.slice(1); this.done++; if (this.files.length) this.next(); else this.ref.close(true); this.cdr.markForCheck(); },
      error: (e: ApiError) => { this.error = `${this.files[0]!.name}: ${e.message}`; this.busy = false; this.ref.disableClose = false; this.cdr.markForCheck(); },
    });
  }
}

/** Two photos of the same project with a handle between them. */
@Component({
  selector: 'app-compare', changeDetection: OnPush,
  template: `<div class="frame"><app-photo [src]="'photos/' + after._id + '/image'" [alt]="after.caption || 'After'" ratio="16 / 9"></app-photo><div class="over" [style.clip-path]="'inset(0 ' + (100 - at) + '% 0 0)'"><app-photo [src]="'photos/' + before._id + '/image'" [alt]="before.caption || 'Before'" ratio="16 / 9"></app-photo></div><i [style.left.%]="at"></i><input type="range" min="0" max="100" [value]="at" (input)="at = +$any($event.target).value" aria-label="Slide between before and now"><span class="l">{{ label(before.stage) }}, {{ before.takenOn | day }}</span><span class="r">{{ label(after.stage) }}, {{ after.takenOn | day }}</span></div><p *ngIf="sample" class="small muted">Sample photos: they come from different places and only show how the comparison works.</p>`,
  styles: [`.frame{position:relative;overflow:hidden;border-radius:4px}.over{position:absolute;inset:0}i{position:absolute;top:0;bottom:0;width:2px;margin-left:-1px;background:#fff;pointer-events:none}i::after{content:'';position:absolute;top:calc(50% - 16px);left:-15px;width:32px;height:32px;border-radius:50%;background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.4)}input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:ew-resize;margin:0}.frame:focus-within{outline:2px solid var(--brand);outline-offset:2px}.l,.r{position:absolute;bottom:10px;background:rgba(15,39,66,.82);color:#fff;font-size:12px;padding:2px 8px;border-radius:3px;pointer-events:none}.l{left:10px}.r{right:10px}p{margin-top:8px}`],
})
export class CompareComponent { @Input() before!: ProjectPhoto; @Input() after!: ProjectPhoto; at = 50; readonly label = stageLabel; get sample(): boolean { return [this.before, this.after].some((p) => p.credit?.startsWith('Sample photo')); } }

/** Photos of one project or of every project the person can see, grouped by month. */
@Component({
  selector: 'app-gallery', changeDetection: OnPush,
  template: `<div class="bar"><div class="chips" role="group" aria-label="Filter by stage"><button [class.on]="!stage" (click)="filterBy('')">All <span class="num">{{ all }}</span></button><button *ngFor="let s of page?.stages" [class.on]="stage === s.stage" (click)="filterBy(s.stage)">{{ label(s.stage) }} <span class="num">{{ s.count }}</span></button></div><button *ngIf="page?.canAdd" class="btn primary" (click)="add()"><app-icon name="add_a_photo"></app-icon>Add photos</button></div>
    <app-error *ngIf="error" [message]="error" (retry)="load()"></app-error><app-skeleton *ngIf="!page && !error" [rows]="3" [height]="150"></app-skeleton>
    <section *ngIf="project && pair && !stage" class="card cmp"><div class="card-head"><h2>Before and now</h2><span class="small muted">Drag to compare</span></div><div class="card-body"><app-compare [before]="pair[0]" [after]="pair[1]"></app-compare></div></section>
    <section *ngFor="let g of groups"><h3 *ngIf="g.label" class="m">{{ g.label }}</h3><div class="grid"><button *ngFor="let p of g.items; trackBy: id" class="shot" (click)="open(p)"><app-photo [src]="'photos/' + p._id + '/thumb'" [alt]="p.caption || label(p.stage) + ' photo'" ratio="4 / 3"><span *ngIf="p.isCover" class="cover">Cover</span></app-photo><span class="cap"><b>{{ p.caption || label(p.stage) }}</b><small>{{ project ? label(p.stage) : p.project.name }} · {{ p.takenOn | day }}</small></span></button></div></section>
    <app-empty *ngIf="page && !page.items.length" icon="photo_library" title="No photos yet" [text]="page.canAdd ? 'Add photos from the site to record progress and share it with the client.' : 'Photos shared by the project team appear here.'"></app-empty>
    <button *ngIf="page && page.items.length < page.total" class="btn more" [disabled]="busy" (click)="more()">Show more photos</button>`,
  styles: [`:host{display:grid;gap:16px;grid-template-columns:minmax(0,1fr)}.bar{display:flex;gap:12px;justify-content:space-between;align-items:center;flex-wrap:wrap}.chips{display:flex;gap:6px;flex-wrap:wrap}.chips button{border:1px solid var(--line);background:var(--surface);border-radius:var(--radius);padding:5px 11px;cursor:pointer;color:var(--ink-2)}.chips .on{background:var(--brand-soft);border-color:var(--brand);color:var(--brand);font-weight:500}.cmp{max-width:860px}.m{color:var(--ink-2);font-size:13px;margin-bottom:8px}.grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(min(220px,46%),1fr))}
    .shot{border:1px solid var(--line);background:var(--surface);padding:0;border-radius:6px;overflow:hidden;text-align:left;cursor:zoom-in;min-width:0}.shot:hover{border-color:var(--line-strong)}.cap{display:block;padding:8px 10px}.cap b{display:block;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cap small{color:var(--ink-3);display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cover{position:absolute;left:8px;top:8px;background:var(--navy);color:#fff;font-size:11px;padding:1px 7px;border-radius:3px}.more{justify-self:center}`],
})
export class GalleryComponent implements OnInit, OnChanges, OnDestroy {
  @Input() project: string | null = null; @Input() stage = ''; @Output() stageChange = new EventEmitter<string>(); @Output() changed = new EventEmitter<void>();
  page: PhotoPage | null = null; groups: { label: string; items: ProjectPhoto[] }[] = []; pair: [ProjectPhoto, ProjectPhoto] | null = null; error = ''; busy = false; readonly label = stageLabel; private asked = ''; private readonly destroy$ = new Subject<void>();
  constructor(private photos: PhotoService, private dialog: MatDialog, private socket: SocketService, private toast: ToastService, private cdr: ChangeDetectorRef) {}
  get all(): number { return this.page?.stages.reduce((a, s) => a + s.count, 0) ?? 0; }
  id = (_: number, p: ProjectPhoto): string => p._id;
  ngOnInit(): void { this.socket.changesOf('photos').pipe(filter((e) => !this.project || e.project === this.project), debounceTime(500), takeUntil(this.destroy$)).subscribe(() => { this.load(); this.changed.emit(); }); }
  ngOnChanges(): void { if (this.asked === `${this.project}|${this.stage}`) return; this.page = null; this.groups = []; this.pair = null; this.load(); }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
  filterBy(stage: string): void { this.stage = stage; this.stageChange.emit(stage); this.load(); }
  load(): void {
    this.error = ''; const [project, stage] = [this.project, this.stage]; this.asked = `${project}|${stage}`;
    this.photos.list({ project, stage, pageSize: 36 }).subscribe({ next: (p) => { if (project === this.project && stage === this.stage) this.show(p); }, error: (e: ApiError) => { this.error = e.message; this.cdr.markForCheck(); } });
  }
  more(): void { this.busy = true; this.photos.list({ project: this.project, stage: this.stage, pageSize: 36, page: this.page!.page + 1 }).pipe(finalize(() => { this.busy = false; this.cdr.markForCheck(); })).subscribe((p) => this.show({ ...p, items: [...this.page!.items, ...p.items] })); }
  open(p: ProjectPhoto): void { openLightbox(this.dialog, this.page!.items, p); }
  add(): void { this.dialog.open(PhotoUploadDialog, { data: { project: this.project ?? undefined }, width: '520px', maxWidth: '94vw' }).afterClosed().subscribe((ok) => { if (ok) { this.toast.success('Photos added'); this.load(); this.changed.emit(); } }); }

  private show(p: PhotoPage): void {
    this.page = p; this.groups = [];
    for (const x of p.items) { const label = new Date(x.takenOn).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }); const last = this.groups[this.groups.length - 1]; if (last?.label === label) last.items.push(x); else this.groups.push({ label, items: [x] }); }
    // A heading for every photo or two only spreads them out; the date is under each picture anyway.
    if (p.items.length < this.groups.length * 3) this.groups = [{ label: '', items: p.items }];
    if (!this.stage) {
      const work = p.items.filter((x) => x.stage !== 'design'); const after = work[0]; const before = p.items.length === p.total ? work[work.length - 1] : work.find((x) => x.stage === 'before');
      this.pair = after && before && after !== before && ['before', 'foundation'].includes(before.stage) ? [before, after] : null;
    }
    this.cdr.markForCheck();
  }
}

export function openLightbox(dialog: MatDialog, items: ProjectPhoto[], start: ProjectPhoto): void {
  dialog.open(LightboxComponent, { data: { items, index: Math.max(0, items.indexOf(start)) }, width: '100vw', height: '100%', panelClass: 'lightbox', autoFocus: false });
}
