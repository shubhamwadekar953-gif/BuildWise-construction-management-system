import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { MonthPage } from './month.page';
import { CALENDAR } from './calendar.config';

@NgModule({
  declarations: [MonthPage],
  imports: [ResourceModule, RouterModule.forChild([{ path: '', pathMatch: 'full', component: MonthPage }, ...resourceRoutes(CALENDAR, 'list')])],
})
export class CalendarModule {}
