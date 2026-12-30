import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { NotificationsPage } from './notifications.page';

@NgModule({ declarations: [NotificationsPage], imports: [SharedModule, RouterModule.forChild([{ path: '', component: NotificationsPage }])] })
export class NotificationsModule {}
