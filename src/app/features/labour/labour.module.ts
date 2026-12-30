import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { LABOUR } from './labour.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(LABOUR)])],
})
export class LabourModule {}
