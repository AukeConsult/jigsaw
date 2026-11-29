import { isDevMode } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { forgetAccountsOnce } from './app/core/stored-user';

// FOR THE TEST OF THE VISITOR ROUTES (to be removed after it): a development build starts once as somebody unknown. Never in a build people use.
if (isDevMode()) forgetAccountsOnce('visitor-routes-1');

bootstrapApplication(App, appConfig).catch((err) => console.error(err));
