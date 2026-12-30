import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { SUPPORT } from './support.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(SUPPORT)])],
})
export class SupportModule {}
