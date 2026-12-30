import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { onlyFocusOnRequest } from './app/core/optimus-autofocus';
import { showStartFailure } from './app/core/start-failure';
import { detectLocale } from './app/core/translation.service';

onlyFocusOnRequest();
bootstrapApplication(App, appConfig)
  .catch((err) => {
    console.error(err);
    showStartFailure(detectLocale());
  });
