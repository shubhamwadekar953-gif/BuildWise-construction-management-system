import { ChangeDetectionStrategy, Component, NgModule } from '@angular/core';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';

/** Site photos of every project the person can see. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="stack"><app-page-header title="Photo gallery" description="Design references, progress and completion photos of your projects"><app-ref-select class="pick" resource="projects" placeholder="All projects" [(ngModel)]="project" (ngModelChange)="sync()"></app-ref-select></app-page-header><app-gallery [project]="project" [stage]="stage" (stageChange)="stage = $event; sync()"></app-gallery></div>`,
  styles: ['.pick{width:260px;max-width:100%}'],
})
export class GalleryPage {
  project: string | null = this.route.snapshot.queryParamMap.get('project'); stage = this.route.snapshot.queryParamMap.get('stage') ?? '';
  constructor(private route: ActivatedRoute, private router: Router) {}
  sync(): void { void this.router.navigate([], { queryParams: { project: this.project || null, stage: this.stage || null }, replaceUrl: true }); }
}

@NgModule({ imports: [SharedModule, RouterModule.forChild([{ path: '', component: GalleryPage }])], declarations: [GalleryPage] })
export class GalleryModule {}
