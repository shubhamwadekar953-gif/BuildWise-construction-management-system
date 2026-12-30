import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { AppComponent } from './app.component';

@Component({ selector: 'app-connection', template: '' })
class ConnectionStubComponent {}

describe('AppComponent', () => {
  it('hosts the router', () => {
    TestBed.configureTestingModule({ imports: [RouterTestingModule], declarations: [AppComponent, ConnectionStubComponent] });
    const f = TestBed.createComponent(AppComponent);
    f.detectChanges();
    expect(f.nativeElement.querySelector('router-outlet')).toBeTruthy();
  });
});
