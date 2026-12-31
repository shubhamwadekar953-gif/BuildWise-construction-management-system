import { HTTP_INTERCEPTORS, HttpClientModule } from '@angular/common/http';
import { APP_INITIALIZER, ErrorHandler, Injectable, NgModule, Optional, SkipSelf } from '@angular/core';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { AuthInterceptor, ChangeInterceptor, ErrorInterceptor, LoadingInterceptor } from './interceptors/http.interceptors';
import { AuthService } from './services/auth.service';
import { InstallService } from './services/install.service';
import { ToastService } from './services/ui.services';

@Injectable()
export class GlobalErrorHandler implements ErrorHandler {
  constructor(private toast: ToastService) {}
  handleError(error: any): void {
    const e = error?.rejection ?? error;
    if (/ChunkLoadError|Loading chunk/.test(String(e?.message))) { this.toast.error('BuildWise was updated. Reload the page to continue.'); return; }
    if (typeof e?.code === 'string' && Array.isArray(e?.errors)) return; // API errors were already announced
    console.error(e);
  }
}

const interceptor = (useClass: any) => ({ provide: HTTP_INTERCEPTORS, useClass, multi: true });

@NgModule({
  imports: [HttpClientModule, MatSnackBarModule],
  providers: [
    interceptor(LoadingInterceptor), interceptor(ChangeInterceptor), interceptor(ErrorInterceptor), interceptor(AuthInterceptor),
    { provide: ErrorHandler, useClass: GlobalErrorHandler },
    { provide: APP_INITIALIZER, useFactory: (auth: AuthService) => () => auth.restore(), deps: [AuthService], multi: true },
  ],
})
export class CoreModule {
  constructor(@Optional() @SkipSelf() parent: CoreModule | null, _install: InstallService /* early, or the browser's install offer is missed */) { if (parent) throw new Error('CoreModule must be imported once, in AppModule'); }
}
