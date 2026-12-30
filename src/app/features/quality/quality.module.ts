import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { QUALITY } from './quality.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(QUALITY)])],
})
export class QualityModule {}
