import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { AppNotification, Rec } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { NOTIFICATION_ICONS } from '../../layout/notification-icons';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="stack narrow"><app-page-header title="Notifications"><label class="check"><input type="checkbox" [(ngModel)]="unread" (ngModelChange)="load(1)">Unread only</label><button class="btn" [disabled]="!data?.unread" (click)="readAll()">Mark all as read</button></app-page-header>
    <section class="card"><app-skeleton *ngIf="!data"></app-skeleton><ng-container *ngIf="data as d"><ul class="list"><li *ngFor="let n of d.items"><app-icon [name]="icons[n.kind]"></app-icon><button class="grow" (click)="open(n)"><span [class.strong]="!n.readAt">{{ n.title }}</span><span class="small muted" *ngIf="n.body">{{ n.body }}</span></button><span class="small muted nowrap">{{ n.createdAt | ago }}</span></li></ul><app-empty *ngIf="!d.items.length" icon="notifications_none" title="You are all caught up"></app-empty><app-paginator *ngIf="d.total > d.pageSize" [page]="d.page" [pageSize]="d.pageSize" [total]="d.total" (go)="load($event)"></app-paginator></ng-container></section></div>`,
  styles: ['.narrow{max-width:860px}button.grow{border:0;background:none;text-align:left;display:grid;cursor:pointer;padding:0}'],
})
export class NotificationsPage implements OnInit {
  data: Rec = null; unread = false; readonly icons = NOTIFICATION_ICONS;
  constructor(private api: ApiService, private router: Router, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void { this.load(1); }
  load(page: number): void { this.api.get('notifications', { page, unread: this.unread || null }).subscribe((d) => { this.data = d; this.cdr.markForCheck(); }); }
  open(n: AppNotification): void { this.api.post(`notifications/${n._id}/read`).subscribe(() => (n.link ? void this.router.navigateByUrl(n.link) : this.load(this.data.page))); }
  readAll(): void { this.api.post('notifications/read-all').subscribe(() => this.load(1)); }
}
