import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { DRAWINGS } from './drawings.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(DRAWINGS)])],
})
export class DrawingsModule {}
