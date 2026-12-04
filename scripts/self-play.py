# THE APP PLAYS BY ITSELF: a browser opens the app, plays as the account "claude" (made when it is not there; it has no sign-in), picks a picture, starts a round and drags every piece to its place with the mouse,
# until the puzzle is solved. It plays with what a person uses (the account list, cards, buttons, the mouse); where a piece belongs is read from the round the page itself is sent. Ends with exit code 1 when it cannot finish.
#
#   python scripts/self-play.py                          watch it play
#   python scripts/self-play.py --human                  as a person: looks through the pictures, and sorts, tries, groups and thinks at a person's speed (self_play_human.py)
#   python scripts/self-play.py --pieces 48 --pause 1    the size nearest 48 that the picture offers, one second between the pieces
#   python scripts/self-play.py --email test@example.com   log on and play as the first account of that login instead; the password is read from JIGSAW_PASSWORD
#   python scripts/self-play.py --live --human           on the public site, as "claude" (no e-mail or password)
#
# Needs Python with Playwright (pip install playwright; playwright install chromium) and, without --live, the dev server and the emulators running (npm run dev; the page at http://localhost:4210).
# It makes the account and rounds and leaves them there. **Every round it plays is private** (one that starts public, as a ready jigsaw's does, is made private before a piece is moved).
# On the public site "claude" is an account that is open to anyone, as every account without a sign-in is: it is in the list of accounts there.
import argparse
import os
import random
import re
import sys
import time
from urllib.parse import urlsplit

from playwright.sync_api import TimeoutError as PlaywrightTimeout
from playwright.sync_api import sync_playwright

sys.dont_write_bytecode = True  # no __pycache__ among the scripts
from self_play_board import POINTER, Board, Hand
from self_play_human import solve_like_a_person

ROUND = re.compile(r'/jigsaw/api/jigsaw/[^/]+/plays/(?!summary$)[^/]+$')
MOVES = re.compile(r'/jigsaw/api/jigsaw/[^/]+/plays/[^/]+/positions$')
START = 'play-round button.btn-primary:has(.bi-play-fill)'  # (found by its icon, so any language does)
CARDS_TRIED = 10
LIVE = 'https://karins-jigsaw.web.app'
PLAYER = {'name': 'Claude', 'username': 'claude'}  # the account it plays as: one with no sign-in (not verified)

def arguments():
    parser = argparse.ArgumentParser(description='The app plays a puzzle by itself.')
    where = parser.add_mutually_exclusive_group()
    where.add_argument('--url', default=os.environ.get('JIGSAW_URL', 'http://localhost:4210'), help='the dev server on this computer')
    where.add_argument('--live', action='store_true', help=f'play on the public site, {LIVE}, as the account "claude"')
    parser.add_argument('--email', help='log on with this e-mail and the password in JIGSAW_PASSWORD (default: play as the account "claude")')
    parser.add_argument('--picture', help='the id of the picture to play (default: the first on the home page that can be played; with --human one of the first)')
    parser.add_argument('--pieces', type=int, help='about this number of pieces: the nearest one the picture offers (default: the fewest)')
    speed = parser.add_mutually_exclusive_group()
    speed.add_argument('--pause', type=float, default=0.3, help='seconds between two pieces')
    speed.add_argument('--human', action='store_true', help='as a person: looks through the pictures, and sorts, tries, groups and thinks at the speed of one')
    parser.add_argument('--headless', action='store_true', help='without a window')
    args = parser.parse_args()
    if args.live:
        if args.email:
            parser.error('the public site is played as "claude": no --email there')
        args.url = LIVE
    elif urlsplit(args.url).hostname not in ('localhost', '127.0.0.1', '::1'):
        parser.error('--url is for this computer; the public site is --live')
    if args.email and not os.environ.get('JIGSAW_PASSWORD'):
        parser.error('set the password of the login in JIGSAW_PASSWORD')
    return args


def ensure_player(request, url):
    """Makes sure the account it plays as is there, with no sign-in."""
    alias = PLAYER['username']
    found = request.get(f'{url}/jigsaw/api/jigsaw-users/by-username/{alias}')
    if found.status == 404:
        made = request.post(f'{url}/jigsaw/api/jigsaw-users', data=PLAYER)
        if not made.ok:
            sys.exit(f'Could not make the account "{alias}": {made.status} {made.text()}')
        print(f'Made the account "{alias}"')
    elif not found.ok:
        sys.exit(f'Could not look for the account "{alias}": {found.status} {found.text()}')
    elif found.json().get('protected'):
        sys.exit(f'The account "{alias}" has a sign-in: it must be one that is not verified.')
    elif found.json().get('name') != PLAYER['name']:
        sys.exit(f'The alias "{alias}" belongs to an account with another name: it is somebody else\'s, and is not played as.')


def choose_player(page, hand, args):
    """Presses the account in the list on the account page, as a person does."""
    alias = PLAYER['username']
    ensure_player(page.request, args.url)
    page.goto(args.url + '/play/account', wait_until='networkidle', timeout=90000)
    page.wait_for_selector('.list-group .list-group-item', timeout=30000)
    search = page.locator('input[name=filter]')  # (there when the list is long)
    if search.count():
        hand.type(search, alias)
    row = page.locator('button.list-group-item').filter(has=page.locator(f'span.small:text-is("{alias}")'))
    hand.think(0.8, 1.8)  # reads the names
    hand.click(row.first)
    page.wait_for_function("!!localStorage.getItem('jigsaw.userId')", timeout=10000)
    print('Playing as', alias)


def log_on(page, hand, args):
    page.goto(args.url + '/login?next=/play/list', wait_until='networkidle', timeout=90000)
    hand.type(page.locator('app-login input[type=email]'), args.email)
    hand.type(page.locator('app-login input[type=password]'), os.environ['JIGSAW_PASSWORD'])
    hand.click(page.locator('app-login button[type=submit]'))
    try:
        # logging on chooses nothing: the first account of the login is chosen on the account page, which goes on to the list
        page.wait_for_url(lambda url: '/login' not in url, timeout=20000)
        hand.click(page.locator('app-my-logon-users .list-group button.list-group-item-action').first)
        page.wait_for_function("!!localStorage.getItem('jigsaw.userId')", timeout=10000)
    except PlaywrightTimeout:
        sys.exit('Could not log on: the e-mail or password was refused, or the login has no account.')
    print('Logged on as', args.email)


def look_around(page, hand):
    """Looks through the home page before choosing: down, up again, and the pointer on a couple of pictures."""
    if not hand.human:
        return
    hand.think(1.0, 2.0)
    hand.move(random.randint(500, 900), random.randint(300, 600))
    for direction in (1, -1):
        for _ in range(random.randint(6, 12)):
            page.mouse.wheel(0, direction * 110)
            page.wait_for_timeout(random.randint(60, 160))
        hand.think(0.6, 1.5)
    cards = page.locator('play-card .card')
    height = page.viewport_size['height']
    seen = [box for i in range(min(cards.count(), 20)) if (box := cards.nth(i).bounding_box()) and 60 < box['y'] < height - 100]
    for box in random.sample(seen, min(2, len(seen))):
        hand.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
        hand.think(0.5, 1.2)


def start_round(page, hand, args):
    """On the page before the puzzle: makes the choices and starts. False when this picture cannot be played."""
    page.wait_for_selector(f'app-puzzel-board, app-round-choice, {START}', timeout=30000)
    if page.locator('app-puzzel-board').count():
        return True  # a round was going: it is gone on with
    if args.pieces and not page.locator('app-round-choice').count():
        return False  # a ready jigsaw has its own number of pieces: with a number asked for, a picture is looked for
    if page.locator('app-round-choice').count():
        free = page.locator('app-round-choice input[name=roundPieces]:not([disabled])')
        keys = [free.nth(i).get_attribute('id') for i in range(free.count())]
        if not keys:
            return False
        if args.pieces:  # the size it offers that is nearest to the number asked for
            keys.sort(key=lambda k: abs(int(page.locator(f'label[for="{k}"]').inner_text()) - args.pieces))
        hand.think(1.0, 2.5)  # looks at the picture
        hand.click(page.locator(f'label[for="{keys[0]}"]'))
        hand.think(0.4, 1.2)
        hand.click(page.locator('label[for^="round-difficulty-"]').first)  # the easiest: the widest snap
        visibility = page.locator('label[for="round-private"]')
        if visibility.count():
            hand.think(0.3, 0.9)
            hand.click(visibility)
    hand.think(0.5, 1.5)
    hand.click(page.locator(START).first)
    page.wait_for_selector('app-puzzel-board', timeout=30000)
    return True


def keep_private(page, args, sent):
    """Makes the round that is open private when it is not: asked as the page asks, with who it says it is. Nothing is played when that fails."""
    if sent.json()['play'].get('private'):
        return
    mine = {name: value for name, value in sent.request.all_headers().items() if name in ('x-jigsaw-user', 'authorization')}
    path = urlsplit(sent.url).path
    answer = page.request.patch(f'{args.url}{path}/privacy', data={'private': True}, headers=mine)
    if not answer.ok or not answer.json().get('private'):
        sys.exit(f'Could not make the round private: {answer.status} {answer.text()}')
    print('Made the round private')


def open_puzzle(page, hand, args, rounds):
    """Opens a puzzle that is not solved yet, and gives the round as the page was sent it."""
    order = list(range(CARDS_TRIED))
    if args.human:
        random.shuffle(order)  # a person does not always take the first
    for card in [0] if args.picture else order:
        rounds.clear()
        if args.picture:
            page.goto(f'{args.url}/play/round/{args.picture}', wait_until='networkidle', timeout=90000)
        else:
            page.goto(args.url + '/play/list', wait_until='networkidle', timeout=90000)
            cards = page.locator('play-card .card')
            cards.first.wait_for(timeout=30000)
            if card >= cards.count():
                continue
            look_around(page, hand)
            hand.click(cards.nth(card))
        if not start_round(page, hand, args):
            continue
        page.wait_for_selector('app-jigsaw-board .placed-object', timeout=30000)
        page.wait_for_timeout(1500)  # the board measures itself and puts the pieces in order
        found = rounds[-1].json() if rounds else None
        if found and found['play']['status'] != 'solved':
            keep_private(page, args, rounds[-1])
            return found
    sys.exit('No picture to play: none on the home page offers a round with these choices.')


def solve(board, pause):
    """Straight to the places: the border first, then row by row; pieces that lie on their places already are left."""
    inside = lambda p: 0 < p['col'] < board.columns - 1 and 0 < p['row'] < board.rows - 1
    todo = {p['id']: p for p in sorted(board.pieces.values(), key=lambda p: (inside(p), p['row'], p['col']))
            if any(abs(at - home) > 0.5 for at, home in zip((p['centerX'], p['centerY']), board.home(p['id'])))}
    tries, looks = {}, 0
    while todo:
        held = board.grab(todo)
        if not held:
            board.search(looks)
            looks += 1
            continue
        looks = 0
        piece_id = held['id']
        board.carry(held, board.home(piece_id))
        if not board.settled(piece_id):
            tries[piece_id] = tries.get(piece_id, 0) + 1
            if tries[piece_id] == 3:
                col, row = board.cell(piece_id)
                sys.exit(f'The piece in column {col + 1}, row {row + 1} does not click into place.')
            continue
        del todo[piece_id]
        board.tell()
        board.page.wait_for_timeout(int(pause * 1000))
    print()


def main():
    args = arguments()
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=args.headless)
        try:
            page = browser.new_context(viewport={'width': 1400, 'height': 850}, locale='en-US').new_page()
            page.add_init_script("localStorage.setItem('jigsaw.helper', 'false')")  # the helper picture would lie over the pieces
            page.add_init_script("localStorage.setItem('play.welcomeShownAt', String(Date.now())); localStorage.setItem('play.tipsOff', 'true')")  # the welcome splash would open instead of the home page
            if not args.headless:
                page.add_init_script(POINTER)
            hand = Hand(page, args.human)
            rounds, saved = [], []
            page.on('response', lambda r: rounds.append(r) if r.request.method == 'GET' and ROUND.search(urlsplit(r.url).path) and r.ok else None)
            page.on('response', lambda r: saved.append(r) if r.request.method == 'PATCH' and MOVES.search(urlsplit(r.url).path) and r.ok else None)
            if args.email:
                log_on(page, hand, args)
            else:
                choose_player(page, hand, args)
            found = open_puzzle(page, hand, args, rounds)
            print(f'Playing {page.url} ({len(found["pieces"])} pieces)')
            started = time.time()
            board = Board(page, hand, found['pieces'])
            if args.human:
                solve_like_a_person(board)
            else:
                solve(board, args.pause)
            # the moves are saved a moment after they are made: the last answer says whether the server has the round as solved
            for _ in range(60):
                if saved and saved[-1].json().get('status') == 'solved':
                    break
                page.wait_for_timeout(500)
            else:
                sys.exit('Every piece is in place on the screen, but the server did not say that the round is solved.')
            print(f'Solved and saved in {time.time() - started:.0f} seconds.')
            page.wait_for_timeout(0 if args.headless else 5000)  # to be seen
        finally:
            browser.close()


if __name__ == '__main__':
    main()
