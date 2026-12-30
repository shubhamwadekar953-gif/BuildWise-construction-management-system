import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { DOCUMENTS } from './documents.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(DOCUMENTS)])],
})
export class DocumentsModule {}
