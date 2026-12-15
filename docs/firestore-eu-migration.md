# Moving the Firestore database of `sevenfriends` to the EU (plan)

Written 1 December 2026. **Nothing in the live project was changed, and none of the commands below that change something has been run.** The facts about the project come from read-only `gcloud` and `firebase` commands and from the code on this computer. The facts about Google's rules come from Google's documentation, read the same day (links at the end).

## In short

- The location of a database cannot be changed. The data has to be exported and imported into a new database.
- **Recommended: (b) delete `(default)` and create it again in `eur3`**, in a maintenance window. No app code changes, and everything that assumes `(default)` keeps working.
- **One condition: it is not documented that a new `(default)` may get another location.** Rehearse in a test project first. If it fails there, use (a), a named database.
- The move does not put all personal data in the EU (see "What the move does not do").
- **Found on the way, and not waiting for the move:** an old function, `canvasApi`, is still live and open to anybody (see below).

## Do now, whatever is decided: the old `canvasApi`

`canvasApi` (codebase `canvas`, deployed 21 November) is still public, with its site `canvas-auke.web.app`. The code was removed from this repo in commit `36bd204`, but the function was never deleted. It got requests as late as 1 December (`GET /api/jigsaw`, `/api/jigsaw-image/...`, answered 200, from an Android phone and a Linux browser on `canvas-auke.web.app/jigsaw`).

Going by the commit closest before its deploy (`fe6d0e9`; the deployed files themselves were not downloaded), **it has no sign-in and no access check at all**: anybody can list, add, change and delete documents in `jigsaw` (the live collection), read and write their pieces and pictures, and so get around private and hidden.

Close it (reversible), or delete it:

```powershell
# NOT YET RUN: closes the function to the internet; undo with --ingress=all
gcloud run services update canvasapi --ingress=internal --region=europe-west1 --project=sevenfriends
```

```powershell
# NOT YET RUN: deletes the function for good
firebase functions:delete canvasApi --region europe-west1 --project sevenfriends
```

## How it is today

### Database

| | |
|---|---|
| Database | `(default)`, the only one; Firestore Native, Standard edition |
| Location | `nam5` (United States), created 2 November 2026 |
| Concurrency, realtime | pessimistic, realtime updates on |
| Free tier | on this database |
| Delete protection | **off** |
| Point-in-time recovery | off (only the last hour is kept) |
| Backup schedules | daily, kept 30 days; weekly (Monday), kept 10 days |
| Backups | 22, in `nam5`, from 11 November to 1 December |
| Size | not known (the backup reports no size) |
| Project's default resource location | **not specified**, and no App Engine app |

The last row matters: Google says the "location for default resources" can never be changed once set. It is not set here.

### Who uses it

| User | Where the code is | Reads and writes | Notes |
|---|---|---|---|
| `api` (Cloud Function, Seven Friends) | `C:\projects\sevenfriends\functions` | Admin SDK, 76 `getFirestore()` calls in 28 files | also takes the Stripe webhook |
| `safeboxReminders` | same | Admin SDK | Cloud Scheduler job, every 5 minutes |
| `jigsawApi` | this repo, `functions/` | Admin SDK, 31 calls in 15 files | |
| `canvasApi` | removed from this repo | Admin SDK | see above |
| Seven Friends web app | `frontend/src/app/core/firestore.ts`, `realtime.service.ts` | **client SDK, read only** (live listeners) | the only direct client access |
| Seven Friends Android, iOS, Windows | `client-wrappers/` | through the web app | all load `https://sevenfriends.io`, so no new app release is needed |
| Karin's jigsaw web and native apps | this repo | none (only through the API) | |
| Scripts | `functions/scripts/push-test.js` (Seven Friends), `scripts/sync-firestore.mjs` (here: indexes and rules only) | Admin SDK | run by hand |

- **No** Firestore triggers are deployed (no Eventarc triggers). Seven Friends has one in its code, `mail-trigger.ts` (`sendMail`), which is not exported. If it is switched on after the move, its region must fit `eur3` (`MAIL_TRIGGER_REGION` is `europe-west1` today, which does).
- **No** extensions, TTL policies, Cloud Run jobs or other scheduler jobs.
- `locate` (`sevenfriends-subprojects\locate`) uses `demo-locate` and no Firestore, and is not deployed here.
- No other project has been given access (project IAM: the owner and the project's own service accounts). One user-made key exists, for `firebase-adminsdk-fbsvc` (4 November), matching the key file in the Seven Friends folder (ignored by git). **Whoever has a copy of that file can reach the database.**
- No code in either repo reads a document's `createTime` or `updateTime` (an import is expected to reset them), and no stored document references were found by a text search.

### Rules, indexes and field overrides

- **Rules** are in the Seven Friends repo (`firestore.rules`): the signed-in person may list their own `incoming-signal`, unread `messages`, `sync` and friend lists; everything else is closed. This repo's rules add nothing (they only deny). **Whether the live rules equal that file was not checked.**
- **Indexes:** 2 composite indexes and 15 field overrides are live. This repo's `firestore.indexes.json` **equals the live state** (compared today). **The Seven Friends file lacks the two `plays` overrides** (`updatedAt`, `userId`), so indexes for a new database must come from this repo's file, not from theirs.
- The overrides that switch indexing off (`items.enc`, `items.circles`, `friend-group.*`) must be in place **before** an import, or large documents may fail to import.
- Storage rules and the Storage bucket (already in the EU) are not touched by this move.

## The jigsaw's trigger (added 15 December 2026, after this plan)

The jigsaw now has a Firestore trigger, `jigsawSummary` (codebase `jigsaw`, in `europe-west1` like the API), which keeps the summary documents of the search (`jigsaw-summaries`, `docs/guide/finding-and-lists.md`). Not yet deployed when this was written; where the sections here say that there are no triggers, it is the exception. When the database is moved:

- **Delete the trigger before the old database** (`firebase functions:delete jigsawSummary --region europe-west1`), since it is tied to where that database is, and deploy it again afterwards, unchanged.
- The index exemption for `jigsaw-summaries.entries` (in `firestore.indexes.json`) must be in place **before the import**, like the other overrides.
- An import does not run triggers, and the summaries come with the export. Afterwards `node scripts/rebuild-summaries.mjs` says whether they match the jigsaws.

## The two ways

| | (a) New named database in `eur3` | (b) New `(default)` in `eur3` |
|---|---|---|
| App code | Every `getFirestore()` in two repos (107 calls, 43 files, best through one helper each), the Seven Friends client, `push-test.js`, the emulator tests | none |
| Config and tools | `firebase.json` in both repos in the list form; `sync-firestore.mjs` rewritten for a database id (Google says the Admin SDK deploys rules to the default database only) | unchanged |
| Preparation | the new database, indexes and rules can all be ready before the window | indexes can only be made during the window |
| Downtime | shorter: export, copy, import, deploy the code | longer: also delete, wait 5 minutes, create, build indexes |
| Rollback before reopening | deploy the old code; the old database is untouched | create `(default)` in `nam5` again and import |
| Free tier | stays with the old `(default)`; the named database does not get it | moves to the new `(default)` |
| Risk left behind | code that forgets the id writes to the US database as long as it exists; open browser tabs keep listening to it until they reload | none of these |
| Unknown | none large | whether `eur3` is accepted for a new `(default)` |

**Why (b):** the cost of (a) is paid for ever (every new app and tool in this project must remember the database id), the cost of (b) is paid once. (b) depends on the rehearsal.

If (a) is chosen: the steps below hold, except that the database is created once under a name (4 to 63 characters, for example `europe`), nothing is deleted until later, and step 7 is "deploy the changed code of both apps". Retire `canvasApi` first, or it goes on using `(default)`.

## What the move does not do

- **Firebase Authentication runs only in the United States** (e-mail addresses, phone numbers, sign-ins).
- OpenAI (the jigsaw's pictures) is in the United States. Hosting, FCM push and the request logs (log buckets `global`) are not tied to the EU.
- A bucket `gcf-v2-sources-757442652591-us-central1` (function source code) stays in the US.
- Copies of the data stay in the US until the **old backups and the export files are deleted** (steps 11 and 12).

So both apps' privacy statements still need the part about transfers. This is not legal advice; whether the GDPR requires the move at all is a separate question (`docs/gdpr-check.md`, article 44 to 46).

A likely gain besides: the functions are in `europe-west1`, so today every database call crosses the Atlantic.

## Rehearsal in a test project (do this first)

The emulator cannot rehearse locations. Use a new project with billing on (export and import need it). You create the project and link billing yourself. **Use made-up data, not a copy of real people's data.**

1. A project, for example `sevenfriends-eur-test`, with Firebase added, and **no default resource location chosen** (so it matches the live one).
2. `(default)` in `nam5`; some documents in subcollections, with large values in an `enc` field; one function in `europe-west1` that reads and writes; a scheduler job; a small page with a live listener.
3. Run the whole of "The window" below against it, with `$P` set to the test project. Write down the time each step takes.

It must answer:

- [ ] Is a new `(default)` in `eur3` accepted after deleting the one in `nam5`? **(decides (a) or (b))**
- [ ] Does `--ingress=internal` close a function also through a Hosting address, and does `--ingress=all` open it again?
- [ ] Do the deployed function and the open page work against the new database without a new deploy or a reload?
- [ ] Are the old rules still there after the delete, or must they be deployed (the plan deploys them either way)?
- [ ] Does the free tier land on the new `(default)` (`freeTier: true`)?
- [ ] Can a `nam5` backup be restored to a database with the id `(default)` (a shorter rollback)?
- [ ] Does the counting script give the same lines for both databases?

## Preparation (days before)

- Agree on the window. It stops **both** apps. Nobody deploys, from any repo or session, from the day before until the end.
- Close or delete `canvasApi`.
- Look at the live rules in the Firebase console and compare with the Seven Friends `firestore.rules`.
- Check that `firebase firestore:indexes --project sevenfriends` still matches this repo's `firestore.indexes.json`.
- Make sure nothing else uses the database (another computer, another repo on GitHub, a copy of the key file). This was only checked on this computer.
- Tell the users. There is no maintenance page in either app; they will see errors.
- **A trial run with the live database, without downtime:** do steps 2, 3 and 4 below while the apps run, with `trial` in place of `final` in the export paths, then delete `verify-eur` and the two `trial` folders. It shows that the import works and how long it takes. Small differences in step 4 are expected here, since the apps are writing.

The variables used below:

```powershell
$P = "sevenfriends"
```

```powershell
$US = "gs://sevenfriends-fsmove-us"
```

```powershell
$EU = "gs://sevenfriends-fsmove-eu"
```

Two buckets for the export files (the names must be free in all of Google Cloud). Google asks for the export bucket by the old database and the import bucket by the new one. Soft delete is off, so a deleted file is really gone.

```powershell
# NOT YET RUN
gcloud storage buckets create $US --location=US --project=$P --uniform-bucket-level-access --public-access-prevention --soft-delete-duration=0
```

```powershell
# NOT YET RUN
gcloud storage buckets create $EU --location=EU --project=$P --uniform-bucket-level-access --public-access-prevention --soft-delete-duration=0
```

A temporary folder to deploy indexes from, so that no repo is changed (CLAUDE.md says indexes are not deployed from here: **this move is an exception that needs your yes**). Never answer yes to deleting indexes, never use `--force`.

```powershell
# NOT YET RUN
$D = "$env:TEMP\fs-move"
New-Item -ItemType Directory -Force "$D\default", "$D\verify" | Out-Null
Copy-Item C:\projects\sevenfriends-subprojects\jigsaw\firestore.indexes.json "$D\default"
Copy-Item C:\projects\sevenfriends-subprojects\jigsaw\firestore.indexes.json "$D\verify"
'{"firestore":{"indexes":"firestore.indexes.json"}}' | Set-Content -Encoding ascii "$D\default\firebase.json"
'{"firestore":[{"database":"verify-eur","indexes":"firestore.indexes.json"}]}' | Set-Content -Encoding ascii "$D\verify\firebase.json"
```

### The counting script

Save it outside the repo, for example as `$D\count.mjs`, and run it from the jigsaw folder (`node $D\count.mjs "(default)"`). It needs credentials (`gcloud auth application-default login`, or `GOOGLE_APPLICATION_CREDENTIALS`). It prints, for each kind of collection, the number of documents and a fingerprint of their content; no personal data. It reads every document once. **Not run, not tested.**

```js
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import path from "node:path";

const require = createRequire(path.resolve("functions/package.json"));
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

initializeApp({ projectId: process.argv[3] ?? "sevenfriends" });
const db = getFirestore(process.argv[2] ?? "(default)");

const sha = (text) => createHash("sha256").update(text).digest("hex");
const plain = (v) =>
  v?.constructor?.name === "DocumentReference" ? `ref:${v.path}`
  : v?.constructor?.name === "Timestamp" ? `time:${v.seconds}.${v.nanoseconds}`
  : Buffer.isBuffer(v) ? `bytes:${v.toString("base64")}`
  : Array.isArray(v) ? v.map(plain)
  : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, plain(v[k])]))
  : v;

const found = new Map();
async function walk(collection, shape) {
  const refs = await collection.listDocuments(); // also the missing parents of subcollections
  for (let i = 0; i < refs.length; i += 200) {
    for (const snap of await db.getAll(...refs.slice(i, i + 200))) {
      if (snap.exists) {
        if (!found.has(shape)) found.set(shape, []);
        found.get(shape).push(sha(JSON.stringify([snap.ref.path, plain(snap.data())])));
      }
      for (const sub of await snap.ref.listCollections()) await walk(sub, `${shape}/*/${sub.id}`);
    }
  }
}
for (const c of await db.listCollections()) await walk(c, c.id);
for (const [shape, hashes] of [...found].sort()) console.log(shape, hashes.length, sha(hashes.sort().join()).slice(0, 16));
```

## The window (way b)

Downtime has not been measured. **Plan two hours (a guess)**; the rehearsal and the trial run replace it with a number. 5 of the minutes are fixed: Google lets a database id be used again only 5 minutes after the delete.

### 1. Stop all writing

Security rules do not stop the backends, so the functions are closed and the job paused. Today all four have ingress `all`.

```powershell
# NOT YET RUN
gcloud scheduler jobs pause firebase-schedule-safeboxReminders-europe-west1 --location=europe-west1 --project=$P
```

```powershell
# NOT YET RUN
foreach ($s in "api", "jigsawapi", "canvasapi") { gcloud run services update $s --ingress=internal --region=europe-west1 --project=$P }
```

- Check that `https://sevenfriends.io/api/...` and `https://karins-jigsaw.web.app/jigsaw/api/...` no longer answer. **The functions stay closed until step 9**: an API that answers while the database is empty would make new accounts and keys that the import then mixes with the old ones.
- Nobody uses the console to edit data, runs `push-test.js`, or runs self-play with `--live`.
- Stripe sends a failed webhook again later; look at its dashboard afterwards.
- Wait a few minutes for running requests to finish.

### 2. Count and export

```powershell
# NOT YET RUN
node $D\count.mjs "(default)" | Tee-Object "$D\before.txt"
```

```powershell
# NOT YET RUN: the whole database; writing is stopped, so the copy is consistent
gcloud firestore export "$US/final" --database='(default)' --project=$P
```

```powershell
# NOT YET RUN
gcloud storage cp -r "$US/final" "$EU/"
```

### 3. Prove the export in a temporary database, before anything is deleted

```powershell
# NOT YET RUN
gcloud firestore databases create --database=verify-eur --location=eur3 --type=firestore-native --project=$P
```

```powershell
# NOT YET RUN
Push-Location "$D\verify"; firebase deploy --only firestore --project $P; Pop-Location
```

```powershell
# NOT YET RUN: after the indexes and overrides are ready
gcloud firestore import "$EU/final" --database=verify-eur --project=$P
```

```powershell
# NOT YET RUN
node $D\count.mjs verify-eur | Tee-Object "$D\verify.txt"
```

### 4. Compare

```powershell
# NOT YET RUN: no output means they are equal
Compare-Object (Get-Content "$D\before.txt") (Get-Content "$D\verify.txt")
```

**Stop here if they differ** (reopen as in step 9; nothing has changed).

### 5. Delete and create `(default)`

**This is the step that cannot be taken back.** Do it only when step 4 was empty. Create no other database in between, or it takes the free tier.

```powershell
# NOT YET RUN
gcloud firestore databases delete --database='(default)' --project=$P
```

Wait at least 5 minutes.

```powershell
# NOT YET RUN
gcloud firestore databases create --database='(default)' --location=eur3 --type=firestore-native --concurrency-mode=pessimistic --project=$P
```

If it refuses `eur3`, go to "Rollback".

### 6. Indexes, then rules

```powershell
# NOT YET RUN
Push-Location "$D\default"; firebase deploy --only firestore:indexes --project $P; Pop-Location
```

```powershell
# NOT YET RUN: wait until nothing is still being built
gcloud firestore operations list --database='(default)' --project=$P
```

```powershell
# NOT YET RUN: from the Seven Friends repo, which owns the rules
Push-Location C:\projects\sevenfriends; firebase deploy --only firestore:rules --project $P; Pop-Location
```

That repo had an uncommitted change in `firebase.json` on 1 December; its rules and index files were clean. Look again before deploying.

### 7. Import

```powershell
# NOT YET RUN
gcloud firestore import "$EU/final" --database='(default)' --project=$P
```

### 8. Check

```powershell
# NOT YET RUN
node $D\count.mjs "(default)" | Tee-Object "$D\after.txt"
```

```powershell
# NOT YET RUN: no output means they are equal
Compare-Object (Get-Content "$D\before.txt") (Get-Content "$D\after.txt")
```

```powershell
# NOT YET RUN: expect eur3 and freeTier true
gcloud firestore databases describe --database='(default)' --project=$P
```

### 9. Reopen and try

```powershell
# NOT YET RUN
foreach ($s in "api", "jigsawapi") { gcloud run services update $s --ingress=all --region=europe-west1 --project=$P }
```

```powershell
# NOT YET RUN
gcloud scheduler jobs resume firebase-schedule-safeboxReminders-europe-west1 --location=europe-west1 --project=$P
```

(`canvasapi` is reopened only if it is meant to live on. If it has been deleted, take it out of step 1.)

- Seven Friends: sign in; send a message between two accounts and see it arrive **without reloading** (the live listener and the rules); the friend list; a safebox item; a reminder runs.
- Karin's jigsaw: the home page and search; play a round and see the moves kept; My rounds and everybody's rounds (the `plays` indexes); a package; the admin.
- Read the function logs for `FAILED_PRECONDITION` (an index is missing), `NOT_FOUND` and `PERMISSION_DENIED`.

## Rollback

| When | What to do |
|---|---|
| Before step 5 | Reopen (step 9) and delete `verify-eur`. Nothing has changed. |
| After step 5, before reopening | Delete the new `(default)` if there is one, wait 5 minutes, create `(default)` in `nam5`, then steps 6 to 9 with `$US/final` in place of `$EU/final`. |
| After reopening | Fix forward if at all possible. Going back is the whole move in reverse, with a new window: going back to the old export would lose everything written since. |

A second safety net: the 22 backups outlive the deleted database until they expire. A backup can only be restored into its own location (`nam5`). Whether it may be restored to the id `(default)` is for the rehearsal.

## After the move

10. Protect the new database and set the backups up again as they were (**schedules are not carried over**):

```powershell
# NOT YET RUN
gcloud firestore databases update --database='(default)' --delete-protection --project=$P
```

```powershell
# NOT YET RUN
gcloud firestore backups schedules create --database='(default)' --recurrence=daily --retention=30d --project=$P
```

```powershell
# NOT YET RUN
gcloud firestore backups schedules create --database='(default)' --recurrence=weekly --day-of-week=MON --retention=10d --project=$P
```

(The weekly backups are kept shorter, 10 days, than the daily ones. That is how it is today; decide whether it was meant.) Point-in-time recovery is off today; leave it or switch it on as a separate decision.

11. Delete the temporary database now, and the export buckets after a few days of good running. They hold all the personal data.

```powershell
# NOT YET RUN
gcloud firestore databases delete --database=verify-eur --project=$P
```

```powershell
# NOT YET RUN: cannot be undone
gcloud storage rm -r $US $EU
```

12. Delete the old `nam5` backups when the rollback is no longer wanted (otherwise they expire by themselves within 30 days):

```powershell
# NOT YET RUN: lists them; delete each with: gcloud firestore backups delete --location=nam5 --backup=<id>
gcloud firestore backups list --location=nam5 --project=$P
```

13. Texts, **only after the move is done**: this repo's `jigsaw-privacy.md` in every language ("Our database is in the United States", with a new date), `docs/privacy-statement.md`, `docs/privacy-statement-notes.md` where it says so, `docs/gdpr-check.md`, and the Seven Friends privacy texts. Sign-in stays in the United States.

## Cost

Export reads and import writes are billed, one for each document, twice over here (trial run and window), plus the counting script's reads. The size is not known; for a database this young they are expected to be small. Prices for `eur3` compared with `nam5` could not be read from the pricing page: look under "Pricing by location" before deciding.

## Open questions

1. May a new `(default)` be in `eur3`? Not documented. (Rehearsal.)
2. How large is the database, and so how long is the window?
3. When may both apps be down, and who on the Seven Friends side agrees?
4. Do the live rules equal the Seven Friends file?
5. Does anything outside this computer use the database or hold a copy of the key file? GitHub was not searched (no `gh` here), and Firestore's data access logs are off by default, so past use cannot be read from them.
6. Delete `canvasApi` and the `canvas-auke` site? Is anybody still using that page?
7. Is Stripe live, so that a payment could happen during the window?
8. How long are the US copies (export files, old backups) kept?

## Sources

- Move data between projects: <https://firebase.google.com/docs/firestore/manage-data/move-data>
- Export and import: <https://firebase.google.com/docs/firestore/manage-data/export-import>
- Manage databases (delete, reuse of an id, delete protection): <https://docs.cloud.google.com/firestore/docs/manage-databases>
- Locations: <https://docs.cloud.google.com/firestore/docs/locations> and <https://firebase.google.com/docs/projects/locations>
- Backups: <https://docs.cloud.google.com/firestore/docs/backups>
- Quotas (free tier): <https://docs.cloud.google.com/firestore/quotas>
- Rules deployment: <https://firebase.google.com/docs/rules/manage-deploy>
- Firebase privacy and security (where Authentication runs): <https://firebase.google.com/support/privacy>
