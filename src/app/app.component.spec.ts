import { TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { AppComponent } from './app.component';

describe('AppComponent', () => {
  it('creates the application with a router outlet', async () => {
    await TestBed.configureTestingModule({ imports: [RouterTestingModule], declarations: [AppComponent] }).compileComponents();
    const f = TestBed.createComponent(AppComponent);
    f.detectChanges();
    expect(f.nativeElement.querySelector('router-outlet')).toBeTruthy();
  });
});
