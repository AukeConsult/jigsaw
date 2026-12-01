# Notes to the privacy statement draft (internal, not for publishing)

Goes with the privacy statement (now in the app, `frontend/public/i18n/<language>/jigsaw-privacy.md`; see `privacy-statement.md`). Written about the first draft: Written 1 December 2026 from reading the code and guides. Nothing was tried in a browser or looked up in the live Firebase project, and no app code was changed. The check against the GDPR, with what public sources said, is in `gdpr-check.md`.

## Where the terms of use (and about page) disagree with the code, or leave things out

**1 December 2026: points 1 to 6 and 8 are put right in the terms** (they now match the privacy statement and link to it). Point 7, who the terms name and who the about page names, is as it was.

1. **"Only you and our administrators can see the whole picture"** (terms §4) holds only for accounts with a sign-in. `GET /jigsaw-image/:id/original` compares the header `X-Jigsaw-User` with the owner (`functions/src/jigsaw/app.ts`), and for an account without a sign-in anyone can send that id.
2. **"It is removed ... after 30 days without use"** (account with no name, terms §4): 30 days is the earliest. Removal happens only when somebody else makes a new account without a name (at most 3 old ones each time) or when that account is asked for (`functions/src/jigsaw/anonymous.ts`). There is no scheduled job.
3. **"Administrators can view, change or remove pictures when needed"** (terms §4): the code does not limit it to "when needed", and it also covers rounds and going into an account.
4. **Deleting the account** (terms §6) lists what goes, but not that the Firebase sign-in and the record `user-account/<uid>` stay. Karin's jigsaw has no way to delete them.
5. **"A picture you add may be sent to ... OpenAI"**: in practice every new picture whose name, categories or motive difficulty is left empty is sent, and names and descriptions are sent for translation, private and hidden pictures included.
6. **Not mentioned in the terms:** the sign-in data and that it is shared with Seven Friends, what anyone can read about an account, that the file name is kept, and server logs.
7. **Who is who:** the terms and the fine print name BlueBoot R&D AS; the about page says a person (Karin Auke) provides the app and gives support. Both pages give a Gmail address as the contact. It is left out of the draft on purpose.
8. The terms do not link to a privacy statement. Add the link when the statement goes into the app, and update the date.

## Things in the code that affect privacy (nothing changed)

Worth deciding on before publishing, since the statement has to admit the first two. **1 December 2026: open accounts are kept as they are on purpose (fast and simple, the person's own choice); the app now says so before playing or saving a picture.** Later the same day: accounts with no name share nothing, and answers carry no other account's id except the list of accounts. The list of accounts is kept as it is (decided). Points 1 and 5 below, and point 1 of the terms list above, now apply to named open accounts only; shared links no longer carry the sender's language.

1. **Accounts without a sign-in can be taken over.** Their ids are in the public list of accounts, and in public rounds and pictures. Whoever sends an id can read private and hidden things, change them and delete the account. The guides call this "no lock"; the combination with public rounds by default and public ids makes it wide.
2. **The public account data is more than the pages show.** `JigsawUsers.publicOf` removes only the sign-in ids, so the settings, picture filter, "about me", created and last used times and level go to anyone who asks.
3. The file name of a picture (`pictureName`) is sent to everyone who may see the picture. File names can contain names, places or dates.
4. Camera data is removed by the page when it redraws the picture. The server does not check or remove it, so a picture sent to the API by other means keeps it.
5. The key of a private picture is in the address of a posted link, so it is in request logs (already noted in the guide).
6. No export of one's own data, and no way to delete the sign-in from this app. Apple and Google require account deletion inside apps that let people make accounts, if the apps are to go in their stores.

## Guide texts that disagree with the code

- `docs/guide/users-and-logon.md` says in "Levels" that an admin gets 404 on others' private and hidden pictures; section 1 of the same file, `jigsaws-and-sharing.md` and the code (`canSee`) say an admin can open them. The draft follows the code.
- `docs/guide/rounds-and-plays.md` still describes an optional e-mail address on the jigsaw account. The code no longer stores one for new accounts. **[TO CHECK: whether old documents in `jigsaw-users` still hold e-mail addresses.]**

## To find out (not in the code)

| Question | Where to look |
|---|---|
| OpenAI: region, whether data sharing is off, data processing agreement | The account's data settings and OpenAI's terms |
| Google data processing terms accepted for the project | Google Cloud and Firebase console |
| What Seven Friends does with `user-account` | The Seven Friends repository |
| Who has access to the Firebase project and who the admins are | IAM in the console; the admin page `/jigsaw` |
| What the browser contacts at Google before and during sign-in | Watch the network in a browser (browser checks are paused) |
| Whether the Android and Windows downloads on the site match this source | The release builds |

Looked up 1 December 2026 (read-only): Firestore is in `nam5` (United States) with point-in-time recovery off and 1 hour of version history; the Storage bucket is in the `EU` multi-region with 7 days of soft delete.

Also looked up: the log bucket `_Default` keeps request and error logs (30 days; **set to 7 days on 1 December 2026**, for both apps of the shared project), `_Required` 400 days (fixed by Google) (Google's audit logs of what is done to the project); logs are exported nowhere else. The database has a daily backup kept 30 days and a weekly one (Mondays) kept 10 days, in `nam5`.

## To decide

Contact address; who is the controller; legal basis for each purpose (the AI above all); minimum age; whether the AI can be turned off; how long logs are kept; how sign-ins are deleted; how requests are answered; whether a data protection assessment is needed (pictures of people, children included, sent to an AI service).
