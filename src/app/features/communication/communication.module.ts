import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { ChatPage } from './chat.page';

@NgModule({ declarations: [ChatPage], imports: [SharedModule, RouterModule.forChild([{ path: '', component: ChatPage }])] })
export class CommunicationModule {}
