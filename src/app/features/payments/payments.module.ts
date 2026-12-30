import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { PAYMENTS } from './payments.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(PAYMENTS)])],
})
export class PaymentsModule {}
