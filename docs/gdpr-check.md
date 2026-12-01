# GDPR check of Karin's jigsaw (internal)

Checked 1 December 2026: the code, the draft of the privacy statement (now in the app, see `privacy-statement.md`), and a few public sources (listed at the bottom). It is a technical check against the rules, not legal advice. Nothing was changed in the app.

**Result: the statement now covers what articles 13 and 14 ask for, except the open points marked in it. The app itself does not yet meet the GDPR on a few points.**

## Cookies

- **We set no cookies.** No code in `frontend/src` or `functions/src` sets one, and seven requests to the live site (pages, two API routes, the two sign-in handler addresses) got no `Set-Cookie`. Not checked in a browser.
- **No cookies does not by itself settle it.** The Norwegian Electronic Communications Act § 3-15 covers any storing or reading on the user's device, so browser storage too. Consent is not needed for what is strictly necessary for a service the user has asked for. (Read from a summary of the Lovdata page, not the exact text.)
- **Our judgement:** the account id, the sign-in and the settings a person chooses fit that exception, so no consent banner. Less clearly necessary: the remembered search texts (`jigsaw.userJigsawText`, `play.userFilter`, `play.feedText.*`). Have this confirmed.
- **One thing to fix or confirm:** on phones, tablets and Safari the Firebase sign-in library loads Google's sign-in frame when the app opens, also for somebody who never signs in (`_shouldInitProactively` in the SDK; `getAuth` in `frontend/src/app/logons/firebase.ts`). That is a contact with Google that is hard to call strictly necessary. Fix: start the sign-in library without the popup part and add it only when Google sign-in is pressed.

## Gaps in the app, most serious first

| GDPR | What is wrong | What would fix it |
|---|---|---|
| Art. 32 and 5(1)(f), security | **Open accounts stay, by the person's own choice (decided 1 December 2026), and the app says so.** An account with no name shares nothing. Ids are told as they are in the answers (the stand-ins for them were removed on 1 December 2026: the app is not secure and cannot be). What is left: the list of accounts, and finding one by alias, give the ids of named open accounts to anybody, who can then use them. | **Decided 1 December 2026: the list is kept**, so an open account can be picked at once. Write down why this risk is accepted. The app now says where an account is made or named that it is private only once verified with a sign-in |
| Art. 25(2), privacy by default | A new round of a **named** account is public, with the player's name. Rounds of accounts with no name are now private. | Make new rounds private, or ask before the first public one |
| Art. 5(1)(c) and 25, only what is needed | Anyone can read every named account's settings, picture filter, "about me", created and last used times. The file name of a picture goes to everyone who sees it. | Send others only name, alias and picture; do not send the file name |
| Art. 17, erasure | A person can delete everything made in this app, but not the sign-in and `user-account/<uid>`. **Decided 1 December 2026: kept for now, since several apps share it and it must first be marked with which apps use it** (`TODO.md`). | Until then, handle a request by hand within one month; if no other app uses the account, delete it |
| Art. 5(1)(e), storage limitation | Accounts and pictures are kept for ever. Removal of unused accounts without a name has no schedule. | Decide a period for unused accounts; run the removal on a schedule |
| Art. 6, legal basis for the AI | Pictures, private ones and ones of children included, go to OpenAI by themselves with no choice. "Contract" is hard to defend, since the app works without the AI. | A switch or a question before the first send (consent), or a written legitimate interest assessment and a way to say no |
| Art. 15 and 20, access and portability | No export. Allowed to do by hand, within one month. | Decide who does it and how |

**Backups (looked up 1 December 2026):** deleted data stays in the database backups for up to 30 days and deleted files can be restored for 7 days; request and error logs are kept 7 days (shortened from 30 on 1 December 2026). That is acceptable if it is said (the statement says it), backups are used only to restore, and there is a routine to delete again what was deleted, should a backup be restored. Such a routine does not exist yet.

## Duties outside the app (cannot be seen in the code)

| GDPR | Needed | State |
|---|---|---|
| Art. 28 | Data processing terms with Google and OpenAI | To confirm they are accepted |
| Art. 26 or 28 | Say in writing what Seven Friends is to this app for the shared sign-in record: same controller, joint controller or separate | To decide; depends on whether sevenfriends.io is its own legal entity |
| Art. 30 | A record of processing activities | None in this repository |
| Art. 33 and 34 | A routine for a data breach: Datatilsynet within 72 hours | None in this repository |
| Art. 35 | Assess whether a data protection impact assessment is needed (pictures of people and children, sent to an AI) | Recommended |
| Art. 44 to 46 | A basis for each transfer out of the EEA. **The Firestore database is in the United States (`nam5`)**, so account, sign-in and round data is stored there; files are in the EU | Google: Data Privacy Framework (confirm the data processing terms). OpenAI: to confirm. An appeal against the Framework was reported still pending at the EU Court of Justice. A database cannot be moved in place: an EU one would mean a new database and a migration, agreed with Seven Friends, which shares it |
| Art. 8 | Age for consent to online services in Norway is 13; a proposal to raise it to 15 was reported, not confirmed adopted | Matters where consent is the basis |
| Art. 37 | Data protection officer | Probably not required; to confirm |
| Art. 12 | The statement in a form people can read and find | Add to the app and translate once the open points are closed |

## Sources

- Ekomloven § 3-15: <https://lovdata.no/lov/2024-12-13-76/%C2%A73-15>
- Firebase privacy and security: <https://firebase.google.com/support/privacy>
- OpenAI data controls: <https://developers.openai.com/api/docs/guides/your-data>
- Age of consent in Norway (law firm overview, found by search): <https://www.linklaters.com/en/insights/data-protected/data-protected---norway>
- Data Privacy Framework appeal (secondary source, found by search): <https://captaincompliance.com/education/latombe-pleas-in-eu-us-data-privacy-framework-appeal-published-in-eu-official-journal/>

The article references are from knowledge of the regulation and were not re-read for this check.
