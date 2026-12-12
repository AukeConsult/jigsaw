# THE RULES FOR A VISITOR, walked in a browser (the ones the page keeps; the numbers are those of docs/guide/users-and-logon.md, "The rules for a visitor"; the rules of the server and the model are in
# functions/test/visitor-rules.test.ts). Prints PASS or FAIL for each rule and ends with exit code 1 when one fails.
#
#   python scripts/visitor-routes.py
#
# Needs the dev server and the emulators running (npm run dev; the page at http://localhost:4210) and Python with Playwright (pip install playwright; playwright install chromium). It works against the emulators only:
# it makes a visitor account with one picture and one round, and deletes them again. The AI is not asked (its two routes are answered here with "not there").
import os
import sys
import time

from playwright.sync_api import sync_playwright

BASE = os.environ.get('JIGSAW_URL', 'http://localhost:4210')
PHOTO = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'frontend', 'public', 'images', 'front.jpg')
HAS_ACCOUNT = "!!localStorage.getItem('jigsaw.userId')"
failed = []


def check(rule, what, ok):
    print(('PASS' if ok else 'FAIL'), rule, what)
    if not ok:
        failed.append(rule)


def menu(page):
    return page.locator('play-helper').inner_text()


def visit(browser):
    page = browser.new_context(viewport={'width': 1100, 'height': 800}, locale='en-US').new_page()
    page.add_init_script("localStorage.setItem('play.welcomeShownAt', String(Date.now())); localStorage.setItem('play.tipsOff', 'true')")  # the welcome splash would open instead of the home page
    for route in ('**/translate**', '**/classify**'):
        page.route(route, lambda r: r.fulfill(status=503, content_type='application/json', body='{"error":"no AI in this walk"}'))
    return page


def go(page, path, wait=2500):
    page.goto(BASE + path, wait_until='networkidle', timeout=90000)
    page.wait_for_timeout(wait)


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = visit(browser)
    uid = None
    picture = None
    try:
        go(page, '/play/list')
        check('V1', 'looking makes no account', not page.evaluate(HAS_ACCOUNT))
        words = menu(page)
        check('V12', 'with no account the menu has Add picture and Filter, and neither Logon nor Packages', 'Add picture' in words and 'Filter' in words and 'Logon' not in words and 'Packages' not in words)

        check('V12', 'the home page menu ends with a person icon, without words, to the account page (with next: back to the page after logging on)', page.locator('play-helper a[href^="/play/account"][aria-label="Logon"]').count() == 1)

        go(page, '/play/account')
        on = page.get_by_role('button', name='Continue anonymously')
        check('V2', 'the account page of somebody not signed in is the question, D1 "Do you have an account?", with three buttons and nothing else', page.locator('play-account play-have-account').count() == 1 and on.count() == 1 and page.locator('play-have-account button.btn-primary').count() == 3 and page.locator('play-account section').count() == 0 and page.locator('play-open-accounts').count() == 0)
        page.get_by_role('button', name='I have an account').click()
        page.wait_for_timeout(300)
        check('V2', 'D2 "Which account do you have?": log in with email or Google, or use my guest account, and Back', page.get_by_role('button', name='Log in with email or Google').count() == 1 and page.get_by_role('button', name='Use my guest account').count() == 1 and page.locator('play-have-account').get_by_role('button', name='Back').count() == 1)
        page.get_by_role('button', name='Use my guest account').click()
        page.wait_for_timeout(1500)
        check('V2', 'D2.B "Press your name": the open accounts, and the line that a guest account is open', page.locator('play-account-guests play-open-accounts').count() == 1 and 'Anybody who knows your name can use this account.' in page.locator('play-have-account').inner_text())
        page.locator('play-have-account').get_by_role('button', name='Back').click()
        page.locator('play-have-account').get_by_role('button', name='Back').click()
        page.wait_for_timeout(300)
        page.get_by_role('button', name='I have no account').click()
        page.wait_for_timeout(300)
        check('V2', 'D3 "Which account do you want to make?": a guest account or one with a login', page.get_by_role('button', name='Make a guest account').count() == 1 and page.get_by_role('button', name='Make an account with a login').count() == 1)
        page.get_by_role('button', name='Make a guest account').click()
        page.wait_for_timeout(300)
        check('V2', 'D4 "What is your name?": one field and Play', page.locator('play-account-name input').count() == 1 and page.get_by_role('button', name='Play', exact=True).count() == 1)
        page.locator('play-have-account').get_by_role('button', name='Back').click()
        page.locator('play-have-account').get_by_role('button', name='Back').click()
        page.wait_for_timeout(300)
        on.click()
        page.wait_for_timeout(1500)
        check('V2', 'Continue anonymously leads home, with no account made', page.url.endswith('/play/list') and not page.evaluate(HAS_ACCOUNT))

        go(page, '/play/mine/addpicture')
        page.locator('play-picture-form input[type=file]').first.set_input_files(PHOTO)
        page.wait_for_timeout(3000)
        page.locator('play-picture-form button.btn-primary', has_text='Save').first.click()
        page.wait_for_timeout(1200)
        asked = page.locator('play-have-account')
        check('V2', 'Save asks "Do you already have an account?" before an account is made', asked.count() == 1 and not page.evaluate(HAS_ACCOUNT))
        check('V2', 'the first screen has three choices: I have an account, I have no account, Continue anonymously', page.locator('play-have-account button.btn-primary').count() == 3 and 'Do you have an account?' in asked.inner_text())

        check('V2', 'and says nothing yet of a kind of account (the open line is on the guest account screens only)', 'Anybody who knows your name' not in asked.inner_text())

        page.get_by_role('button', name='Continue anonymously').click()
        page.wait_for_timeout(7000)
        uid = page.evaluate("localStorage.getItem('jigsaw.userId')")
        check('V3', 'the account is kept in the browser, with an empty name and alias', bool(uid) and uid == page.evaluate("localStorage.getItem('jigsaw.anonId')")
              and page.evaluate("async (id) => { const u = await (await fetch('/jigsaw/api/jigsaw-users/' + id)).json(); return u.name === '' && u.username === '' && u.anonymous === true; }", uid))
        check('V14', 'after Save the person stays on the picture, with a note that it is saved', '/play/mine/picture/' in page.url and page.locator('play-picture-form .alert-success').count() == 1)
        picture = page.url.split('/play/mine/picture/')[-1].split('?')[0]
        page.get_by_role('link', name='Start playing').click()
        page.wait_for_timeout(3500)
        page.get_by_role('button', name='Start the round').click()
        page.wait_for_timeout(4000)
        check('V14', 'and Start playing there leads into the puzzle, with no second question', '/play/jigsaw/' in page.url and page.locator('app-puzzel-board').count() == 1)
        round_id = page.url.split('round=')[-1]
        # (a round is listed once a piece has been moved)
        page.evaluate("""async ([j, r, u]) => { const h = { 'X-Jigsaw-User': u, 'Content-Type': 'application/json' };
            const piece = (await (await fetch(`/jigsaw/api/jigsaw/${j}/plays/${r}`, { headers: h })).json()).pieces[0];
            await fetch(`/jigsaw/api/jigsaw/${j}/plays/${r}/positions`, { method: 'PATCH', headers: h, body: JSON.stringify({ moves: [{ id: piece.id, centerX: piece.centerX + 5, centerY: piece.centerY + 5, layer: 2 }] }) }); }""", [picture, round_id, uid])

        go(page, '/play/mine/pictures')
        check('V10', 'My pictures shows the picture, with the notice', page.locator('app-my-jigsaws').inner_text().find('front') >= 0 and page.locator('play-keep-notice .alert').count() == 1)
        chips = page.locator('app-my-jigsaws .segmented').first.inner_text()  # (the second is the choice of rows or cards)
        check('V11', 'no filter "Public" or "In a package"', 'Private' in chips and 'Public' not in chips and 'In a package' not in chips)
        check('V7', 'the notice says that logging on moves nothing', 'does not move them' in page.locator('play-keep-notice').inner_text())
        check('V12', 'an account without a name has Logon in the menu', 'Logon' in menu(page))
        go(page, '/play/mine/rounds')
        check('V10', 'My rounds shows the round, with the notice', page.locator('app-my-round-list').inner_text().find('front') >= 0 and page.locator('play-keep-notice .alert').count() == 1)

        # making the account, right where it is asked for: the same dialogs, with no Continue anonymously
        page.get_by_role('button', name='Make an account').click()
        page.wait_for_timeout(300)
        asked = page.locator('play-keep-notice play-have-account')
        check('V6', 'the dialogs are right in the notice, and D1 has no Continue anonymously (such an account shares nothing)', page.url.endswith('/play/mine/rounds') and asked.count() == 1 and page.get_by_role('button', name='Continue anonymously').count() == 0 and asked.locator('button.btn-primary').count() == 2)
        page.get_by_role('button', name='I have no account').click()
        page.get_by_role('button', name='Make a guest account').click()
        name = 'Walk ' + str(int(time.time()))[-6:]
        alias = name.lower().replace(' ', '-')
        page.locator('#have-account-name').fill(name)
        check('V6', 'the guest account says it is open', 'Anybody who knows your name can use this account.' in asked.inner_text())
        page.get_by_role('button', name='Play', exact=True).click()
        page.wait_for_timeout(3500)
        me = page.evaluate("async (id) => await (await fetch('/jigsaw/api/jigsaw-users/' + id)).json()", uid)
        check('V6', 'the same UID has the name and alias, and is no longer without a name', page.evaluate("localStorage.getItem('jigsaw.userId')") == uid and me.get('name') == name and me.get('username') == alias and not me.get('anonymous') and not me.get('protected'))
        check('V6', 'the notice is gone', page.locator('play-keep-notice .alert').count() == 0)

        # a new visitor again: the question stops them before a puzzle too
        other = visit(browser)
        go(other, '/play/list')
        other.locator('play-card .card').first.click()
        other.wait_for_timeout(3500)
        other.get_by_role('button', name='Start the round').click()
        other.wait_for_timeout(1500)
        check('V2', 'Start the round asks too, before an account is made', other.locator('play-have-account').count() == 1 and not other.evaluate(HAS_ACCOUNT) and '/play/round/' in other.url)
    finally:
        if uid:
            page.evaluate("""async ([j, u]) => { const h = { 'X-Jigsaw-User': u };
                if (j) { await fetch(`/jigsaw/api/jigsaw/${j}/plays`, { method: 'DELETE', headers: h }); await fetch(`/jigsaw/api/jigsaw/${j}`, { method: 'DELETE', headers: h }); }
                await fetch(`/jigsaw/api/jigsaw-users/${u}`, { method: 'DELETE', headers: h }); }""", [picture, uid])
        browser.close()

print('\nAll rules walked pass.' if not failed else f'\nFAILED: {", ".join(sorted(set(failed)))}')
sys.exit(1 if failed else 0)
