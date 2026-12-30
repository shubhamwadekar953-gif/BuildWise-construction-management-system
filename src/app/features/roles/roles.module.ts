import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { RolesPage } from './roles.page';

@NgModule({ declarations: [RolesPage], imports: [SharedModule, RouterModule.forChild([{ path: '', component: RolesPage }])] })
export class RolesModule {}
