import { LOCALE_ID, NgZone, DestroyRef, inject, provideAppInitializer } from '@angular/core';
import ro from '@angular/common/locales/ro';
import { observeLanguage, romanian } from './i18n/language';
import { NzModalService } from 'ng-zorro-antd/modal';
import { ApplicationConfig, isDevMode, provideZoneChangeDetection } from '@angular/core';
import {expandCard} from './shared/card-motion';
import { withViewTransitions, provideRouter, withRouterConfig, withInMemoryScrolling, withPreloading } from '@angular/router';
import { IdlePreloadingService } from './core/services/idle-preloading.service';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { firebaseAuthInterceptor } from './core/interceptors/auth.interceptor';
import { Capacitor } from '@capacitor/core';
import { provideServiceWorker } from '@angular/service-worker';
import { getApp, initializeApp, provideFirebaseApp } from '@angular/fire/app';
import { browserLocalPersistence, browserSessionPersistence, getAuth, indexedDBLocalPersistence, initializeAuth, provideAuth } from '@angular/fire/auth';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import {
  LineChartOutline,
  CalendarOutline,
  DashboardOutline,
  DeleteOutline,
  EditOutline,
  FileExcelOutline,
  FilePdfOutline,
  FireOutline,
  InboxOutline,
  PlusOutline,
  RiseOutline,
  SearchOutline,
  ThunderboltOutline,
  TrophyOutline,
  UserOutline,
  PlayCircleOutline,
  CheckCircleOutline,
  CheckOutline,
  ForwardOutline,
  HeartOutline,
  CloseOutline,
  EyeInvisibleOutline,
  EyeOutline,
  SettingOutline,
  LogoutOutline,
  GlobalOutline,
  DownloadOutline,
  LoadingOutline,
  HeartFill,
  MessageOutline,
  ReloadOutline,
  ArrowLeftOutline,
  ArrowRightOutline,
  PlayCircleFill,
  BulbOutline,
  UpOutline,
  DownOutline,
  FilterOutline,
  IdcardOutline,
  CameraOutline,
  LockOutline,
} from '@ant-design/icons-angular/icons';
import { getFirebaseConfig } from './core/config/runtime-config';
import { routes } from './app.routes';
import { NZ_I18N, en_US, ro_RO } from 'ng-zorro-antd/i18n';
import { registerLocaleData } from '@angular/common';
import en from '@angular/common/locales/en';

registerLocaleData(en);
registerLocaleData(ro);

export const appConfig: ApplicationConfig = {
  providers: [
    { provide: LOCALE_ID, useValue: romanian ? 'ro-RO' : 'en-US' },
    provideAppInitializer(() => {
      if (typeof document === 'undefined') return;
      const observer = inject(NgZone).runOutsideAngular(() => observeLanguage(document));
      inject(DestroyRef).onDestroy(() => observer?.disconnect());
    }),
    NzModalService,
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes, withViewTransitions({skipInitialTransition:true,onViewTransitionCreated:expandCard}), withRouterConfig({ canceledNavigationResolution: 'computed' }), withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }), withPreloading(IdlePreloadingService)),
    provideAnimationsAsync(),
    provideHttpClient(withInterceptors([firebaseAuthInterceptor])),
    // PWA service worker
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode() && !Capacitor.isNativePlatform(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
    // Firebase/Auth
    provideFirebaseApp(() => initializeApp(getFirebaseConfig())),
    // A native cold start only needs the locally persisted user. Start the browser
    // provider helper on demand when a user actually chooses a popup provider.
    provideAuth(() => Capacitor.isNativePlatform()
      ? initializeAuth(getApp(), {
          persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence],
        })
      : getAuth()),

    provideNzIcons([
      LineChartOutline,
  CalendarOutline,
      DashboardOutline,
      DeleteOutline,
      EditOutline,
      FileExcelOutline,
      FilePdfOutline,
      FireOutline,
      InboxOutline,
      PlusOutline,
      RiseOutline,
      SearchOutline,
      ThunderboltOutline,
      TrophyOutline,
      UserOutline,
      PlayCircleOutline,
      CheckCircleOutline,
      CheckOutline,
      ForwardOutline,
      HeartOutline,
      CloseOutline,
      EyeOutline,
      EyeInvisibleOutline,
      SettingOutline,
      LogoutOutline,
      GlobalOutline,
      DownloadOutline,
      LoadingOutline,
      HeartFill,
      MessageOutline,
      ReloadOutline,
      ArrowLeftOutline,
  ArrowRightOutline,
  PlayCircleFill,
  BulbOutline,
  UpOutline,
  DownOutline,
      FilterOutline,
      IdcardOutline,
      CameraOutline,
      LockOutline,
    ]),
    { provide: NZ_I18N, useValue: romanian ? ro_RO : en_US },
  ],
};
