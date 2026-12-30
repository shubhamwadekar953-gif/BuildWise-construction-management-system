import { HttpClient } from '@angular/common/http';
import { Component } from '@angular/core';
import { Rec } from '../../core/models';
@Component({ template: `<section class="card"><app-empty icon="lock" title="You do not have access to this page" text="Ask your company administrator if you need it for your work."><a class="btn primary" routerLink="/dashboard">Go to dashboard</a></app-empty></section>` }) export class ForbiddenPage {}
@Component({ template: `<section class="card"><app-empty icon="explore_off" title="This page does not exist" text="The link may be old or mistyped."><a class="btn primary" routerLink="/dashboard">Go to dashboard</a></app-empty></section>` }) export class NotFoundPage {}

/** The licences of the bundled pictures ask for a visible credit. */
@Component({
  template: `<div class="stack"><app-page-header title="Photo credits" description="Sample pictures that come with BuildWise. Each was resized or cropped. They show real places that have no link to your company. Credits for project photos are in the photo viewer."></app-page-header><section class="card"><div class="table-wrap"><table class="table"><thead><tr><th>Picture</th><th>Original</th><th>Author</th><th>Licence</th></tr></thead><tbody><tr *ngFor="let c of items$ | async"><td><app-photo [asset]="c.file.replace('.webp', '')" ratio="3 / 2" alt=""></app-photo></td><td><a [href]="c.page" target="_blank" rel="noopener noreferrer">{{ c.title }}</a></td><td>{{ c.by }}</td><td><a *ngIf="c.licenceUrl; else plain" [href]="c.licenceUrl" target="_blank" rel="noopener noreferrer">{{ c.licence }}</a><ng-template #plain>{{ c.licence }}</ng-template></td></tr></tbody></table></div></section></div>`,
  styles: ['app-photo{width:84px;border-radius:3px}'],
})
export class CreditsPage { readonly items$ = this.http.get<Rec[]>('assets/photos/credits.json'); constructor(private http: HttpClient) {} }
