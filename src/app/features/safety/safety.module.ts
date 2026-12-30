import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { SAFETY } from './safety.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(SAFETY)])],
})
export class SafetyModule {}
