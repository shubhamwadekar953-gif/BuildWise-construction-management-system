import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { SITES } from './sites.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(SITES)])],
})
export class SitesModule {}
