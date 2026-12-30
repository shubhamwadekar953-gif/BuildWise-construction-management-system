import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { USERS } from './users.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(USERS)])],
})
export class UsersModule {}
