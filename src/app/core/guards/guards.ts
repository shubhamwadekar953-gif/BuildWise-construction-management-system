import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivate, CanActivateChild, CanDeactivate, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { Observable } from 'rxjs';
import { AuthService } from '../services/auth.service';

/** Requires a session, plus `data.permission` when a route declares one. The API enforces the same rules. */
@Injectable({ providedIn: 'root' })
export class AuthGuard implements CanActivate, CanActivateChild {
  constructor(private auth: AuthService, private router: Router) {}
  canActivate(route: ActivatedRouteSnapshot, state: RouterStateSnapshot): boolean | UrlTree {
    if (!this.auth.user) return this.router.createUrlTree(['/auth/login'], { queryParams: { returnUrl: state.url } });
    if (route.data['superAdmin'] && !this.auth.user.isSuperAdmin) return this.router.createUrlTree(['/forbidden']);
    return this.auth.can(route.data['permission']) || this.router.createUrlTree(['/forbidden']);
  }
  canActivateChild(route: ActivatedRouteSnapshot, state: RouterStateSnapshot): boolean | UrlTree { return this.canActivate(route, state); }
}

@Injectable({ providedIn: 'root' })
export class GuestGuard implements CanActivate {
  constructor(private auth: AuthService, private router: Router) {}
  canActivate(): boolean | UrlTree { return !this.auth.user || this.router.createUrlTree(['/dashboard']); }
}

export interface HasUnsavedChanges { canLeave(): boolean | Observable<boolean>; }
@Injectable({ providedIn: 'root' })
export class UnsavedChangesGuard implements CanDeactivate<HasUnsavedChanges> {
  canDeactivate(c: HasUnsavedChanges): boolean | Observable<boolean> { return c.canLeave ? c.canLeave() : true; }
}
