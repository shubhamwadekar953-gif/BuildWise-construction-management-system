import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { ARCHITECTS } from './architects.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(ARCHITECTS)])],
})
export class ArchitectsModule {}
