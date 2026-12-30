import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { MATERIALS } from './materials.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(MATERIALS)])],
})
export class MaterialsModule {}
