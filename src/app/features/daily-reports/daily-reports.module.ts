import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { DAILY_REPORTS } from './daily-reports.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(DAILY_REPORTS)])],
})
export class DailyReportsModule {}
