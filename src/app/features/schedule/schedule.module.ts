import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { GanttPage } from './gantt.page';
import { SCHEDULE } from './schedule.config';

@NgModule({
  declarations: [GanttPage],
  imports: [ResourceModule, RouterModule.forChild([{ path: 'timeline', component: GanttPage, data: { crumb: 'Timeline' } }, ...resourceRoutes(SCHEDULE)])],
})
export class ScheduleModule {}
