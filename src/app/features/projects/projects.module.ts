import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { ProjectDetailPage } from './project-detail.page';
import { ProjectCostsComponent, ProjectPlanComponent, ProjectRecordsComponent } from './project-overview.component';
import { PROJECTS } from './projects.config';

/** List and form come from the record engine; the project itself has its own page. */
const routes = resourceRoutes(PROJECTS).map((r) => (r.path === ':id' ? { ...r, component: ProjectDetailPage } : r));

@NgModule({ declarations: [ProjectDetailPage, ProjectCostsComponent, ProjectPlanComponent, ProjectRecordsComponent], imports: [ResourceModule, RouterModule.forChild(routes)] })
export class ProjectsModule {}
