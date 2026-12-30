import { NgModule } from '@angular/core';
import { SharedModule } from '../shared/shared.module';
import { BreadcrumbsComponent, GlobalSearchComponent, NotificationMenuComponent, ShellComponent, SidebarComponent, TopbarComponent } from './layout.components';

import { ConnectionComponent, InstallPage, QuickActionsSheet, TabBarComponent } from './mobile.components';

@NgModule({ imports: [SharedModule], declarations: [BreadcrumbsComponent, GlobalSearchComponent, NotificationMenuComponent, ShellComponent, SidebarComponent, TopbarComponent, ConnectionComponent, InstallPage, QuickActionsSheet, TabBarComponent], exports: [ShellComponent, ConnectionComponent] })
export class LayoutModule {}
