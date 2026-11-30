---
name: self-play
description: Starts the app playing a jigsaw by itself in a browser (scripts/self-play.py) against the dev server on this computer. Use when the user asks to start self-play, to let the app or "claude" play a puzzle, to demo playing, or to check that a round can be put together from start to solved.
---

# Let the app play by itself

`scripts/self-play.py` opens a browser, plays as the account `claude` (the script makes it when it is missing; it has no sign-in), starts a round and drags every piece to its place until it is solved. Everything it takes: `python scripts/self-play.py --help`.

## Steps
1. **The dev server and the emulators must be running.** Both of these must answer 200:
   `http://localhost:4210/play/list` and `http://localhost:4210/jigsaw/api/health`.
   If not, ask the user to run `npm run dev` and stop here.
2. **Run it** from the repository root, with a time limit of 10 minutes (many pieces take minutes):
   `python -u scripts/self-play.py`
   - With a window, so the user can watch. Add `--headless --pause 0` when only the result matters (a check).
   - `--human` when the user wants it to look like a person playing: it looks through the pictures, sorts out the border, tries wrong places and builds groups before moving them home, at a person's speed (not with `--pause`; the way of playing is `scripts/self_play_human.py`). About 10 to 15 seconds a piece, so always run it in the background. A round that is going is gone on with at its own size, whatever `--pieces` says.
   - `--pieces N` when the user names a number: a picture is cut into the nearest size it offers. Say which size was played when it is not N.
   - `--picture <id>`, `--pause <seconds>` when asked for. Every round it plays is private.
3. **Report** the last lines: how many pieces, how long, solved and saved or not. When it stops with an error, give the message, and find the cause before changing the script.

## Limits
- `--live` plays on the public site (https://karins-jigsaw.web.app) as `claude`, which has no sign-in there either. **Only when the user asks for the public site in that request**: it makes an account and rounds that stay, in the Firebase project shared with Seven Friends. No step 1 then. Without `--live` the script runs against this computer only.
- A login with a password (`--email`): never ask for the password or set it yourself. Give the user the commands to run in their own terminal (`$env:JIGSAW_PASSWORD = "..."`, then the script).
- Local rounds stay in the emulator. A size of a picture that `claude` has solved is not offered to it again, so runs move on to other sizes and pictures.
