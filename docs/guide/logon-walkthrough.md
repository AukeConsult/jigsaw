# The three kinds of account: a walkthrough

Part of the project guide. **Read this to follow a person through the app, one kind of account at a time; the rules themselves are in `users-and-logon.md` and are not repeated here: each step names the rule it comes from** (V1 to V17, D1 to D4, B.1 to B.4, S3.x, L1 to L10). When this file and `users-and-logon.md` disagree, that file is right: change this one.

**Not the same as "Situation 1, 2, 3" in `users-and-logon.md`.** Those chapters are three *journeys* (taking a challenge, opening a picture's link, pressing the person icon). This file is three *kinds of account*, and each kind can take any of those journeys. To keep them apart this file says **kind 1, kind 2, kind 3**.

| | **Kind 1: anonymous** | **Kind 2: guest account** | **Kind 3: a login** |
|---|---|---|---|
| What it is | an account **without a name** (empty name and alias; B.1), or no account yet | an account **with a name**, open (B.2) | an account **verified** by 1 to 7 logins (B.3) |
| Who can act as it | anybody who knows its id | anybody who knows its name or id | only somebody signed in with one of its logins |
| In the list "Press your name" | no | yes | no (it is logged in to) |
| Share and Challenge | asks to make an account (V15) | yes | yes |
| Its rounds | always private (V15) | public or private | public or private |
| What needs a login (L1 to L10) | none of it | none of it | all of it |
| Kept | removed after 30 days unused (V8) | kept | kept |

**The two questions are separate.** *Has it a name?* decides sharing (V15). *Is it verified?* decides L1 to L10. Kind 1 has neither, kind 2 has a name only, kind 3 has both.

## Kind 1: anonymous
**Who:** somebody who has not said who they are. First no account at all, then, when something needs one, an account without a name.

1. **Arrives and looks.** A link, or the home page. The person sees pictures, rounds and challenge pages. **Nothing is made** (V1). The menu has Add picture and Rounds, no My page, and a person icon without words as its last entry (V12).
2. **Presses Start** (a picture, or Take the challenge). The dialog is shown: **Log on or create an account** (D1; also shown to an account without a name, V2) with **Log on with password**, **Log on with guest account**, **Create an account** and **Continue anonymously** (D1.D).
3. **Continues anonymously.** The account without a name is made, or this browser's own is taken up (`jigsaw.anonId`), and the round starts. The round is private, whatever was asked (V15). The browser's language is kept on it (V17).
4. **Adds a picture.** The same question. After Save the person stays on the picture's page (V14). At most **5** pictures (V4). My pictures and My games say that what is there is deleted after 30 days unless an account is made (V10).
5. **Presses Share or Challenge.** The button is there, but it asks for an account (V15): the dialogs open **without** Continue anonymously (`mayContinue` false). When the account has its name, the button works as usual.
6. **Opens a package.** The page has a link "Log on to add it to my pictures" and says they must log on or create an account before playing package pictures; pressing a picture opens a popup that says the same, with Cancel and the log-on link. The account page then shows **Log on with password, Log on with guest account, Create an account, Cancel** (D1; Cancel goes back and makes nothing).
7. **Leaves.** Nothing is asked. After 30 days without use the account, its pictures, rounds and hearts are deleted (V8).
8. **Moves on** (the way out is the same question):

| answer | what happens | becomes |
|---|---|---|
| Create an account → guest account (D1.C, D3.A, D4) | the nameless account is given the name; same UID, what it has stays | kind 2 |
| Create an account → account with a login (D1.C, D3.B) | the sign-in page; the account is made from the login at once (V16); the nameless account takes the name and is verified (B.3.4) | kind 3 |
| Log on with password (D1.A) | the sign-in page; **nothing is moved to the account that is logged on to** (V7) | kind 3 (another account) |
| Log on with guest account (D1.B, D2) | the person presses their name and plays as it; nothing is moved (V7) | kind 2 (another account) |

## Kind 2: guest account
**Who:** somebody who gave a name and nothing else. Open on purpose: no password, for fast and simple use, the person's own choice.

1. **Made.** In D4 ("What is your name?") the alias is made from the name, plain; a number is added only when the plain one is taken (B.3.2 is the same for a login). If somebody open already has the name, D4 asks **"There is already someone called …. Is that you?"**: Yes plays as it, No makes a new one with a number. The open line, "Anybody who knows your name can use this account.", is under D2.B and D4 only.
2. **Comes back.** On another day or another device: **Log on with guest account → press your name** (D1.B, D2). No password is asked. A locked account is not in that list.
3. **The account page** (S3.A.3): who plays with **Switch account**; the warning "This account is open to anyone … Add a password to make it private" with **Add a password** (it leads to the sign-in page and comes back); Profile (name, alias, About me); Language and country; Delete my account. **There is no Sign-in card and no Sign out**: nobody is signed in (the card is there only for somebody signed in). Switch account lets the account go.
4. **Plays and makes.** Everything outside L1 to L10. Up to **5** pictures, private or hidden. Share and Challenge work, and its rounds can be public.
5. **What it does not get.** No owner public pictures, no packages (the page of a package has a link "Add a password to your account before playing package pictures" and says "You must log on or add a password to your account before adding this package."; **pressing a picture of the package opens a popup that says the same, with Cancel and Add a password**, as for a visitor but to the account page with `lock=1`), no levels, **no public page of its own** (its name is only words, nobody can follow it), no links, no license (L1 to L7).
6. **Moves on.** **Add a password** leads to the sign-in page; when the login is done it is the **same account** (same UID), now verified: kind 3. Nothing it has is moved.

## Kind 3: a login
**Who:** somebody signed in with Google, email and password or an emailed link, with an account verified for that login.

1. **Arrives.** One of: **Log in** (D2.A), **Make an account with a login** (D3.B), **Add a password** on a guest account, or a **link code** from another device. The sign-in page is `/login`, and `?next=` leads back to the page the person came from.
2. **Which account plays after the login** (chosen only when there is something to choose):

| the login has | what happens |
|---|---|
| no account | one is made from it at once, with no question (V16): the name is the login's name, else the part of the email before the `@`, else Player; the alias from the name |
| exactly one | it plays at once |
| several | **none plays** until the person chooses on the account page (S3.B.2); no admin is inside one either |
| a code waiting (`I have a code`, a link) | the code's account is used **before** an account is made |

3. **The account page** (S3.B.1): who plays with Switch account, the profile, language and country, **Show my home page and Sign out under Switch account** (decided 2026-12-20; one under the other, not side by side), the **Sign-in** card (who is signed in, the list of logins), Delete my account. With none playing it asks "What is your name?" and shows the box **Accounts of this sign-in** and, under **Other account options**, a field for a code and Make a new account (S3.B.2, S3.B.3).
4. **What it has.** All of L1 to L10: owner public pictures, packages (My packages), room for 100 pictures that are not on the front page (250 with the license) or none for a publisher or an admin, levels, a public page at `/play/<alias>/…` with its banner and Share, up to 5 links, the full license, the filters Public and In a package, being private, and the question before a new alias is saved.
5. **More devices.** **Add another sign-in** makes a code (ten letters and digits, one use, 10 minutes). The other device opens its link or types the code; no alias is asked. Up to **7** logins; the eighth is refused (409). Ten wrong codes make that login wait 10 minutes (429).
6. **The gate.** Every call of an account that needs a login carries the token: a good one passes, none or a bad one is 401, a good one for another account is 403, Firebase out of reach is 503 and never a way through. Looking is answered for nobody and asks no login.
7. **Signs out.** The login, the account that plays, the home filter and the session choices go. The person **falls back to this browser's account without a name** (kind 1) and the question is shown again.
8. **Loses a login.** Any login may remove another. Removing the **last** one makes the account open again (kind 2, if it has a name) and **it loses its level**; the page warns first.
9. **Deletes the account.** Only the account itself or an admin. Refused (409) while it has packages, while another login besides the one that asks is verified for it (not for an admin), and for the last admin. Its pictures, rounds, hearts, blog posts and offers go with it; the Firebase login and `user-account/<uid>` stay (Seven Friends shares them).
10. **An admin** acts as any account with only the admin's own login, and only after **choosing** to go into it (Open on `/jigsaw`). The logins of an account stay its own.

## What is kept when a person moves between kinds
| from → to | same UID | what stays |
|---|---|---|
| 1 → 2 (D4) | yes | everything |
| 2 → 3 (Add a password) | yes | everything |
| 1 → 3 (D3.B) | yes | everything; the account takes the name and is verified |
| any → another existing account (D2.A, D2.B, a code) | no | **nothing is moved** (V7); the page says so |
| 3 → 1 (Sign out) | no | the account without a name of this browser comes back, with what it had; the verified account is untouched |
| 3 → 2 (last login removed) | yes | everything except the level |

## Open points
Not decided; also not in `TODO.md` until they are.
- **Does a guest account that nobody uses ever go?** V8 and "Accounts without a name" only say an account **without a name** is removed after 30 days. Nothing says a named guest account is. It is kept now.
- **Taking a challenge is open to kind 1, sending one is not** (A.2.1 against V15). It is consistent, but the guide never says so in one place.
- **A second admin mark** (`user-account/<uid>`), **the first admin** (any account may make itself one while there is none) and **the AI-use route** (`/jigsaw-users/:id/token-usage` is not restricted by account) are in `TODO.md`.
- **Phone (SMS) login** is not built.
- **The terms, the privacy statement and the guide still say "verify it with a sign-in"** (legal texts with a date; the screens say "password" since 2026-12-20). Decide the wording and the new date together.
- **The walk `scripts/visitor-routes.py` was changed for the new D1 (2026-12-20) and has not been run.**

Tests: `visitor-rules.test.ts` (V1 to V17, kind 1), `have-account.test.ts` (D1 to D4), `account-limits.test.ts` (L1 to L3), `user-levels.test.ts` and `logons.test.ts` (kind 3: the gate, levels, admin), `sign-out.test.ts`, `follow.test.ts` (L5), and the walk `scripts/visitor-routes.py` (V1 to V17 in a browser, not run this session).
