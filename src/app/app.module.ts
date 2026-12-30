import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { AppComponent } from './app.component';
import { AppRoutingModule } from './app-routing.module';
import { CoreModule } from './core/core.module';
import { ForbiddenPage, NotFoundPage } from './features/system/system.pages';
import { LayoutModule } from './layout/layout.module';
import { SharedModule } from './shared/shared.module';

@NgModule({ declarations: [AppComponent, ForbiddenPage, NotFoundPage], imports: [BrowserModule, BrowserAnimationsModule, CoreModule, SharedModule, LayoutModule, AppRoutingModule], bootstrap: [AppComponent] })
export class AppModule {}
