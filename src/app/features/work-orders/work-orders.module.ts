import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { WORK_ORDERS } from './work-orders.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(WORK_ORDERS)])],
})
export class WorkOrdersModule {}
