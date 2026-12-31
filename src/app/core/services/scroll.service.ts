import { ViewportScroller } from '@angular/common';
import { Injectable } from '@angular/core';
import { Router, Scroll } from '@angular/router';
import { filter } from 'rxjs/operators';

/**
 * A new screen starts at the top and Back returns to where the person was.
 * Changing a tab or a filter stays on the same screen, so the page does not jump; another page of a list starts at its top.
 */
@Injectable({ providedIn: 'root' })
export class ScrollService {
  private last = '';
  constructor(router: Router, view: ViewportScroller) {
    view.setHistoryScrollRestoration('manual');
    router.events.pipe(filter((e): e is Scroll => e instanceof Scroll)).subscribe((e) => {
      const url = router.parseUrl(e.routerEvent.urlAfterRedirects); const page = url.queryParams['page'] ?? '';
      const here = e.routerEvent.urlAfterRedirects.split(/[?#]/)[0]!; const [before, pageBefore] = this.last.split('?');
      this.last = `${here}?${page}`;
      if (e.position) view.scrollToPosition(e.position);
      else if (here !== before || page !== pageBefore) view.scrollToPosition([0, 0]);
    });
  }
}
