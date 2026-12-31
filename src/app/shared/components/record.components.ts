import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges } from '@angular/core';
import { finalize } from 'rxjs/operators';
import { Rec } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/ui.services';
import { DialogService } from './dialogs';

@Component({
  selector: 'app-comments', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ol><li *ngFor="let c of items"><app-avatar [name]="c.author?.name"></app-avatar><div><p><span class="strong">{{ c.author?.name }}</span>&ngsp;<span class="small muted">{{ c.createdAt | ago }}</span></p><p class="body">{{ c.body }}</p></div></li></ol>
    <p *ngIf="loaded && !items.length" class="muted">No comments yet.</p>
    <form (ngSubmit)="send()"><label class="sr-only" for="cmt">Write a comment</label><textarea id="cmt" name="cmt" class="control" [(ngModel)]="text" placeholder="Write a comment" maxlength="4000" (keydown.control.enter)="send()"></textarea><button class="btn sm primary" [disabled]="!text.trim() || busy">Post comment</button></form>`,
  styles: [':host{display:grid;gap:16px}ol{display:grid;gap:14px}li{display:flex;gap:10px}.body{white-space:pre-wrap;overflow-wrap:anywhere}form{display:grid;gap:8px;justify-items:end}'],
})
export class CommentsComponent implements OnChanges {
  @Input() resource = ''; @Input() id = ''; items: Rec[] = []; text = ''; busy = false; loaded = false;
  constructor(private api: ApiService, private cdr: ChangeDetectorRef) {}
  ngOnChanges(): void { this.load(); }
  load(): void { this.api.watch<Rec[]>(`${this.resource}/${this.id}/comments`).subscribe((r) => { this.items = r; this.loaded = true; this.cdr.markForCheck(); }); }
  send(): void {
    if (!this.text.trim() || this.busy) return;
    this.busy = true;
    this.api.post(`${this.resource}/${this.id}/comments`, { body: this.text.trim() }).pipe(finalize(() => { this.busy = false; this.cdr.markForCheck(); })).subscribe((c) => { this.items = [...this.items, c]; this.text = ''; });
  }
}

@Component({
  selector: 'app-attachments', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-file-upload *ngIf="canAdd" [path]="resource + '/' + id + '/attachments'" [keep]="false" (uploaded)="load()"></app-file-upload>
    <ul class="list files"><li *ngFor="let f of items"><app-icon name="description"></app-icon><div class="grow"><button class="link truncate" (click)="get(f)">{{ f.name }}</button><p class="small muted">{{ f.size | fileSize }} · {{ f.uploadedBy?.name }} · {{ f.createdAt | ago }}</p></div><button *ngIf="canAdd" class="icon-btn" (click)="remove(f)" [attr.aria-label]="'Remove ' + f.name"><app-icon name="delete"></app-icon></button></li></ul><p *ngIf="loaded && !items.length" class="muted">No files attached.</p>`,
  styles: [':host{display:grid;gap:12px}.files li{padding-left:0;padding-right:0}.link{border:0;background:none;padding:0;color:var(--brand);cursor:pointer;max-width:100%;display:block;text-align:left}'],
})
export class AttachmentsComponent implements OnChanges {
  @Input() resource = ''; @Input() id = ''; @Input() canAdd = true; items: Rec[] = []; loaded = false;
  constructor(private api: ApiService, private cdr: ChangeDetectorRef, private dialogs: DialogService) {}
  ngOnChanges(): void { this.load(); }
  load(): void { this.api.watch<Rec[]>(`${this.resource}/${this.id}/attachments`).subscribe((r) => { this.items = r; this.loaded = true; this.cdr.markForCheck(); }); }
  get(f: Rec): void { this.api.download(`files/${f._id}`, {}, f.name).subscribe(); }
  remove(f: Rec): void { this.dialogs.confirm('Remove file?', `"${f.name}" will be deleted permanently.`, 'Remove file', true).subscribe((ok) => ok && this.api.delete(`files/${f._id}`).subscribe(() => this.load())); }
}

@Component({
  selector: 'app-versions', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<form *ngIf="canAdd" (ngSubmit)="save()" class="new"><app-file-upload label="Upload a new version" [ngModel]="file" name="file" (ngModelChange)="file = $event"></app-file-upload>
      <ng-container *ngIf="file"><div class="field"><label for="vl">Version label</label><input id="vl" name="label" class="control" [(ngModel)]="label" maxlength="10" placeholder="R1"></div><div class="field"><label for="vn">What changed</label><input id="vn" name="note" class="control" [(ngModel)]="note" maxlength="500"></div><button class="btn primary sm" [disabled]="!label.trim() || busy">Save version</button></ng-container></form>
    <ol class="list"><li *ngFor="let v of items; let first = first"><span class="strong">{{ v.label }}</span><div class="grow"><button class="link truncate" (click)="get(v)">{{ v.file?.name }}</button><p class="small muted">{{ v.note }} · {{ v.uploadedBy?.name }} · {{ v.uploadedAt | ago }}</p></div><app-status *ngIf="first" value="active" label="Current"></app-status></li></ol>`,
  styles: [':host{display:grid;gap:12px}.new{display:grid;gap:12px}li{padding-left:0!important;padding-right:0!important}.link{border:0;background:none;padding:0;color:var(--brand);cursor:pointer;max-width:100%;display:block;text-align:left}'],
})
export class VersionsComponent implements OnChanges {
  @Input() resource = ''; @Input() id = ''; @Input() canAdd = true; items: Rec[] = []; file: string | null = null; label = ''; note = ''; busy = false;
  constructor(private api: ApiService, private cdr: ChangeDetectorRef, private toast: ToastService) {}
  ngOnChanges(): void { this.load(); }
  load(): void { this.api.watch<Rec[]>(`${this.resource}/${this.id}/versions`).subscribe((r) => { this.items = r; this.cdr.markForCheck(); }); }
  get(v: Rec): void { this.api.download(`files/${v.file._id}`, {}, v.file.name).subscribe(); }
  save(): void {
    this.busy = true;
    this.api.post(`${this.resource}/${this.id}/versions`, { file: this.file, label: this.label.trim(), note: this.note.trim() || undefined }).pipe(finalize(() => { this.busy = false; this.cdr.markForCheck(); }))
      .subscribe(() => { this.toast.success(this.resource === 'drawings' ? 'Revision saved. Submit it for review again.' : 'New version saved'); this.file = null; this.label = this.note = ''; this.load(); });
  }
}

export const VERBS: Record<string, string> = { create: 'created this', update: 'edited', delete: 'deleted this', submit: 'submitted for approval', approve: 'approved', reject: 'rejected', attach: 'attached a file', detach: 'removed a file', receive: 'received goods', new_version: 'added a version', add_photo: 'added a photo', remove_photo: 'removed a photo', login: 'signed in', muster: 'recorded attendance for', issue: 'issued', order: 'placed the order', start: 'started', complete: 'completed', publish: 'published', award: 'awarded', pass: 'passed', fail: 'failed', cancel: 'cancelled', close: 'closed', export: 'exported' };
@Component({
  selector: 'app-history', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ol><li *ngFor="let h of items"><p><span class="strong">{{ h.userName }}</span> {{ verb(h.action) }} <span class="small muted">{{ h.createdAt | ago }}</span></p><p *ngIf="h.note" class="note">{{ h.note }}</p>
    <ul *ngIf="h.action === 'update'"><li *ngFor="let c of h.changes" class="small muted"><span>{{ c.field | humanize }}</span>: {{ show(c.from) }} → {{ show(c.to) }}</li></ul></li></ol><p *ngIf="loaded && !items.length" class="muted">No changes recorded yet.</p>`,
  styles: ['ol>li{padding:0 0 16px 18px;border-left:1px solid var(--line-strong);position:relative;margin-left:5px}ol>li:last-child{border-color:transparent;padding-bottom:0}ol>li::before{content:"";position:absolute;left:-5px;top:6px;width:9px;height:9px;border-radius:50%;background:var(--brand)}.note{color:var(--ink-2);overflow-wrap:anywhere}'],
})
export class HistoryComponent implements OnChanges {
  @Input() resource = ''; @Input() id = ''; @Input() version: unknown; items: Rec[] = []; loaded = false;
  constructor(private api: ApiService, private cdr: ChangeDetectorRef) {}
  ngOnChanges(): void { this.api.watch<Rec[]>(`${this.resource}/${this.id}/history`).subscribe((r) => { this.items = r; this.loaded = true; this.cdr.markForCheck(); }); }
  verb = (a: string): string => VERBS[a] ?? a.replace(/_/g, ' ');
  show(v: Rec): string {
    if (v === null || v === undefined || v === '') return 'empty';
    if (Array.isArray(v)) return `${v.length} item${v.length === 1 ? '' : 's'}`;
    if (typeof v === 'object') return 'details';
    if (/^[a-f\d]{24}$/.test(String(v))) return 'another record';
    if (/^\d{4}-\d\d-\d\dT/.test(String(v))) return String(v).slice(0, 10);
    return String(v).slice(0, 80);
  }
}

const DONE: Record<string, string> = { submit: 'Submitted', approve: 'Approved', reject: 'Rejected', cancel: 'Cancelled', receive: 'Goods received', order: 'Ordered', issue: 'Issued', publish: 'Published', start: 'Started', complete: 'Completed', award: 'Awarded', resolve: 'Resolved', reopen: 'Reopened', close: 'Closed', void: 'Voided', pass: 'Passed', fail: 'Failed' };
/** Who moved the record from step to step, and when. */
@Component({
  selector: 'app-trail', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ol><li class="good"><app-icon name="edit_note" [size]="16"></app-icon><div><b>Created</b><p class="small muted">{{ record.createdBy?.name || 'System' }}<br>{{ record.createdAt | day: true }}</p></div></li>
    <li *ngFor="let l of record.workflowLog" [class.bad]="bad(l.action)" [class.good]="!bad(l.action)"><app-icon [name]="bad(l.action) ? 'close' : 'check'" [size]="16"></app-icon><div><b>{{ label(l.action) }}</b><p class="small muted">{{ l.byName }}<br>{{ l.at | day: true }}</p><p *ngIf="l.note" class="small">{{ l.note }}</p></div></li>
    <li *ngIf="waiting" class="wait"><app-icon name="hourglass_empty" [size]="16"></app-icon><div><b>Waiting for approval</b><p class="small muted">Someone other than the submitter decides</p></div></li></ol>`,
  styles: [':host{display:block}ol{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(170px,1fr))}li{display:flex;gap:9px;min-width:0}app-icon{width:24px;height:24px;border-radius:50%;display:grid;place-items:center;flex:none;background:var(--mute-soft)}.good app-icon{background:var(--good-soft);color:var(--good)}.bad app-icon{background:var(--bad-soft);color:var(--bad)}.wait app-icon{background:var(--warn-soft);color:var(--warn)}b{font-weight:600}p{overflow-wrap:anywhere}'],
})
export class TrailComponent {
  @Input() record: Rec;
  bad = (a: string): boolean => ['reject', 'cancel', 'void', 'fail'].includes(a);
  label = (a: string): string => DONE[a] ?? a.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
  get waiting(): boolean { return ['pending_approval', 'under_review', 'submitted'].includes(this.record.status); }
}
