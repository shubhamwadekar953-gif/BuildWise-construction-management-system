import { Component } from '@angular/core';
import { ScrollService } from './core/services/scroll.service';
import { ThemeService } from './core/services/ui.services';

@Component({ selector: 'app-root', template: '<app-connection></app-connection><router-outlet></router-outlet>' })
export class AppComponent {
  /** Injected here so that the saved theme and the scroll position apply from the first screen on. */
  constructor(readonly theme: ThemeService, _scroll: ScrollService) {}
}
