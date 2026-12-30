import { Component } from '@angular/core';
import { ThemeService } from './core/services/ui.services';

@Component({ selector: 'app-root', template: '<app-connection></app-connection><router-outlet></router-outlet>' })
export class AppComponent {
  /** Injected here so that the saved theme applies before the first screen. */
  constructor(readonly theme: ThemeService) {}
}
