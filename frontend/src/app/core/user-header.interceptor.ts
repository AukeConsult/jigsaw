import { HttpInterceptorFn } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { storedGuestId, storedUserId } from './stored-user';

/** A call a guest takes part in: about one jigsaw (its rounds), the guest's own list of rounds, or the guest itself. */
const aboutRounds = (url: string): boolean => ['/jigsaw/', '/jigsaw-users/guest.', '/jigsaw-guests/'].some((start) => url.startsWith(environment.jigsawApi + start));

/**
 * Every request to the API says who asks (the header `X-Jigsaw-User`, the UID of the user who plays), so the lists show a jigsaw that only its owner sees to the owner. It is read straight from the
 * browser's storage (the user service itself uses the HttpClient). A call that says who asks itself keeps its own. Nothing else is said for an admin: the key of an admin is the login itself, the Bearer
 * token that every call carries (`authTokenInterceptor`); the server sees from it that the login is an admin's (`createGate`).
 * **While no account is chosen, the calls about rounds say the guest of the device** (`aboutRounds`); everywhere else a guest is nobody, and its id is told to nothing else.
 */
export const userHeaderInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(environment.jigsawApi) || req.headers.has('X-Jigsaw-User')) return next(req);
  const id = storedUserId() ?? (aboutRounds(req.url) ? storedGuestId() : null);
  return next(id ? req.clone({ setHeaders: { 'X-Jigsaw-User': id } }) : req);
};
