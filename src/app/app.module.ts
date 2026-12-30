import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { ServiceWorkerModule } from '@angular/service-worker';
import { environment } from '../environments/environment';
import { AppComponent } from './app.component';
import { AppRoutingModule } from './app-routing.module';
import { CoreModule } from './core/core.module';
import { CreditsPage, ForbiddenPage, NotFoundPage } from './features/system/system.pages';
import { LayoutModule } from './layout/layout.module';
import { SharedModule } from './shared/shared.module';

@NgModule({ declarations: [AppComponent, CreditsPage, ForbiddenPage, NotFoundPage], imports: [BrowserModule, BrowserAnimationsModule, ServiceWorkerModule.register('ngsw-worker.js', { enabled: environment.production, registrationStrategy: 'registerWhenStable:10000' }), CoreModule, SharedModule, LayoutModule, AppRoutingModule], bootstrap: [AppComponent] })
export class AppModule {}
