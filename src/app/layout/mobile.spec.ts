import { HttpClientTestingModule } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { RouterTestingModule } from '@angular/router/testing';
import { ServiceWorkerModule } from '@angular/service-worker';
import { BehaviorSubject } from 'rxjs';
import { AuthService } from '../core/services/auth.service';
import { InstallService } from '../core/services/install.service';
import { LayoutModule } from './layout.module';
import { ConnectionComponent, quickActions, TabBarComponent } from './mobile.components';

describe('mobile app', () => {
  const as = (dashboard: string, allowed: string[], isClient = false): any => { const user = { role: { dashboard } }; return { user$: new BehaviorSubject(user), user, isClient, can: (p?: string) => !p || allowed.includes(p) }; };
  const setup = (auth: any) => TestBed.configureTestingModule({ imports: [LayoutModule, HttpClientTestingModule, RouterTestingModule, NoopAnimationsModule, MatSnackBarModule, ServiceWorkerModule.register('', { enabled: false })], providers: [{ provide: AuthService, useValue: auth }] });
  const tabs = (el: HTMLElement) => [...Array.from(el.querySelectorAll('nav > *'))].map((x) => x.getAttribute('aria-label') ?? x.getAttribute('href') ?? 'more');

  it('gives each role its own tabs, within its rights', () => {
    setup(as('site_engineer', ['projects:read', 'tasks:read', 'daily-reports:create']));
    const f = TestBed.createComponent(TabBarComponent); f.detectChanges();
    expect(tabs(f.nativeElement)).toEqual(['/dashboard', '/projects', 'Quick actions', '/tasks', 'more']);
  });
  it('hides tabs and the action button that a role may not use', () => {
    setup(as('site_engineer', ['projects:read']));
    const f = TestBed.createComponent(TabBarComponent); f.detectChanges();
    expect(tabs(f.nativeElement)).toEqual(['/dashboard', '/projects', 'more']);
  });
  it('offers clients complaints, never site photos', () => {
    expect(quickActions(as('client', ['complaints:create', 'projects:read', 'documents:create'], true)).map((a) => a.link)).toEqual(['/complaints/new']);
    expect(quickActions(as('site_engineer', ['complaints:create', 'projects:update'])).map((a) => a.label)).toEqual(['Take site photos']);
  });
  it('announces a lost connection and clears it again', () => {
    setup(as('admin', []));
    const f = TestBed.createComponent(ConnectionComponent); f.detectChanges();
    window.dispatchEvent(new Event('offline')); f.detectChanges(); expect(f.nativeElement.textContent).toContain('No connection');
    window.dispatchEvent(new Event('online')); f.detectChanges(); expect(f.nativeElement.textContent).not.toContain('No connection');
    expect(TestBed.inject(InstallService).canInstall$.value).toBeFalse();
  });
});
