import { HttpInterceptorFn } from '@angular/common/http';
import { tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { homeCache } from '../jigsaw/home-cache';
import { storedUserId } from './stored-user';

/**
 * Every request to the API says who asks (the header `X-Jigsaw-User`, the UID of the user who plays), so the lists show a jigsaw that only its owner sees to the owner. It is read straight from the
 * browser's storage (the user service itself uses the HttpClient). A call that says who asks itself keeps its own. Nothing else is said for an admin: the key of an admin is the login itself, the Bearer
 * token that every call carries (`authTokenInterceptor`); the server sees from it that the login is an admin's (`createGate`). **A call that writes (not a GET) also clears what the home page kept for a minute** (`homeCache`), before it is sent and when it is done.
 */
export const userHeaderInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(environment.jigsawApi)) return next(req);
  const writes = req.method !== 'GET';
  if (writes) homeCache.clear();
  const id = req.headers.has('X-Jigsaw-User') ? null : storedUserId();
  const sent = next(id ? req.clone({ setHeaders: { 'X-Jigsaw-User': id } }) : req);
  return writes ? sent.pipe(tap({ complete: () => homeCache.clear() })) : sent;
};
