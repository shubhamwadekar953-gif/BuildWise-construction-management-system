import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { ClockPage, MusterPage } from './attendance.pages';
import { ATTENDANCE } from './attendance.config';

@NgModule({
  declarations: [ClockPage, MusterPage],
  imports: [ResourceModule, RouterModule.forChild([{ path: 'muster', component: MusterPage, data: { crumb: 'Muster sheet' } }, { path: 'clock', component: ClockPage, data: { crumb: 'My check-in' } }, ...resourceRoutes(ATTENDANCE)])],
})
export class AttendanceModule {}
