import 'zone.js';
import { preferPortrait } from './mobile/portrait';
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

preferPortrait();
bootstrapApplication(App, appConfig)
  .catch((err) => {
    console.error(err);
    document.dispatchEvent(new Event('fittrack:startup-error'));
  });
