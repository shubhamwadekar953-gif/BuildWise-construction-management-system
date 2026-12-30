import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { QUOTATIONS } from './quotations.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(QUOTATIONS)])],
})
export class QuotationsModule {}
