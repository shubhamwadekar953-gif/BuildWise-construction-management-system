import { NgModule } from '@angular/core';
import { SharedModule } from '../shared/shared.module';
import { BreadcrumbsComponent, GlobalSearchComponent, NotificationMenuComponent, ShellComponent, SidebarComponent, TopbarComponent } from './layout.components';

@NgModule({ imports: [SharedModule], declarations: [BreadcrumbsComponent, GlobalSearchComponent, NotificationMenuComponent, ShellComponent, SidebarComponent, TopbarComponent], exports: [ShellComponent] })
export class LayoutModule {}
