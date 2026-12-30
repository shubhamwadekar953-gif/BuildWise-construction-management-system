import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { ProjectOverviewComponent } from './project-overview.component';
import { PROJECTS } from './projects.config';

@NgModule({
  declarations: [ProjectOverviewComponent],
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes({ ...PROJECTS, extras: [ProjectOverviewComponent] })])],
})
export class ProjectsModule {}
