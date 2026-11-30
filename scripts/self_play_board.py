# What scripts/self-play.py does with the mouse: the hand that moves it, and the board of a round as a player has it (take a piece, carry it, put it down).
import math
import random
import sys

from playwright.sync_api import TimeoutError as PlaywrightTimeout

PIECE = 'app-jigsaw-board .placed-object[data-id="${CSS.escape(id)}"]'

# the first of these pieces that the mouse can take now, and where: a point of it that nothing lies over, with the piece a few pixels all round it (a press on the very edge of what is shown of a piece, cut
# off at the end of the scroller, takes nothing)
GRAB = """(ids) => {
  for (const id of ids) {
    const piece = document.querySelector(`%s`);
    if (!piece) continue;
    const box = piece.getBoundingClientRect();
    for (const [fx, fy] of [[0.5, 0.5], [0.3, 0.5], [0.7, 0.5], [0.5, 0.3], [0.5, 0.7], [0.25, 0.25], [0.75, 0.75]]) {
      const x = box.left + box.width * fx, y = box.top + box.height * fy;
      const here = ([across, down]) => document.elementFromPoint(x + across, y + down)?.closest('.placed-object') === piece;
      if ([[0, 0], [-3, 0], [3, 0], [0, -3], [0, 3]].every(here)) return { id, x, y, dx: x - box.left - box.width / 2, dy: y - box.top - box.height / 2 };
    }
  }
  return null;
}""" % PIECE

# the piece that lies over the middle of this one, or null
COVER = """(id) => {
  const piece = document.querySelector(`%s`);
  if (!piece) return null;
  const box = piece.getBoundingClientRect();
  const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)?.closest('.placed-object');
  return top && top !== piece ? top.dataset.id : null;
}""" % PIECE

# where a place of the picture (in stored pixels) is on the screen: the canvas is the picture area, as wide as it is stored and drawn at the board's scale
ON_SCREEN = """([x, y]) => {
  const canvas = document.querySelector('app-jigsaw-board canvas');
  const box = canvas.getBoundingClientRect();
  const scale = box.width / canvas.width;
  return [box.left + x * scale, box.top + y * scale];
}"""

# the other way: where the middle of a piece is now, in stored pixels of the picture
WHERE = """(id) => {
  const piece = document.querySelector(`%s`);
  if (!piece) return null;
  const canvas = document.querySelector('app-jigsaw-board canvas');
  const area = canvas.getBoundingClientRect();
  const scale = area.width / canvas.width;
  const box = piece.getBoundingClientRect();
  return [(box.left + box.width / 2 - area.left) / scale, (box.top + box.height / 2 - area.top) / scale];
}""" % PIECE

# the pieces that are on their places
PLACED = "() => [...document.querySelectorAll('app-jigsaw-board .placed-object[data-id]:not(.is-loose)')].map((e) => e.dataset.id)"

IS_PLACED = """(id) => {
  const piece = document.querySelector(`%s`);
  return !!piece && !piece.classList.contains('is-loose');
}""" % PIECE

# the piece scroller area a step further on, and from the end back to the start
SCROLL = """(smooth) => {
  const frame = document.querySelector('app-jigsaw-board .store-scroller');
  if (!frame) return;
  const across = frame.scrollWidth > frame.clientWidth + 1;
  const at = across ? frame.scrollLeft : frame.scrollTop;
  const shown = across ? frame.clientWidth : frame.clientHeight;
  const next = at + shown >= (across ? frame.scrollWidth : frame.scrollHeight) - 1 ? 0 : at + shown * 0.8;
  // back to the start at once: a long smooth scroll is not over by the next step, which would then go on from half way and never show the first pieces
  frame.scrollTo({ [across ? 'left' : 'top']: next, behavior: smooth && next ? 'smooth' : 'auto' });
}"""

# a pointer drawn on the page: a browser that is played by a script shows no mouse of its own. It takes no clicks, so the pieces under it are found as before
POINTER = """addEventListener('DOMContentLoaded', () => {
  const dot = document.createElement('div');
  dot.id = 'self-play-pointer';
  dot.style.cssText = 'position:fixed;left:-40px;top:-40px;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;border:2px solid #fff;background:rgba(220,40,40,.65);box-shadow:0 0 4px rgba(0,0,0,.6);pointer-events:none;z-index:2147483647;transition:transform .1s';
  document.documentElement.append(dot);
  addEventListener('pointermove', (e) => { dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px'; }, true);
  addEventListener('pointerdown', () => (dot.style.transform = 'scale(.7)'), true);
  addEventListener('pointerup', () => (dot.style.transform = ''), true);
});"""


class Hand:
    """Moves the mouse and clicks: at once, or (human) as a person does, with the time it takes to look and to get there."""

    def __init__(self, page, human):
        self.page, self.human = page, human
        self.x, self.y = 700, 400

    def think(self, shortest, longest):
        if self.human:
            self.page.wait_for_timeout(int(random.uniform(shortest, longest) * 1000))

    def move(self, x, y):
        if not self.human:
            self.page.mouse.move(x, y, steps=15)
        else:
            from_x, from_y = self.x, self.y
            far = math.hypot(x - from_x, y - from_y)
            steps = max(8, int((0.2 + far / 1100 * random.uniform(0.8, 1.3)) * 60))  # further takes longer
            bend = random.uniform(-0.08, 0.08)  # a hand does not go in a straight line
            for step in range(1, steps + 1):
                t = step / steps
                eased = t * t * (3 - 2 * t)  # slow, fast, slow
                side = math.sin(math.pi * t) * bend
                self.page.mouse.move(from_x + (x - from_x) * eased - (y - from_y) * side, from_y + (y - from_y) * eased + (x - from_x) * side)
                self.page.wait_for_timeout(16)
        self.x, self.y = x, y

    def see(self, locator):
        """Turns the wheel until it is well on the screen, as a person looking for it does."""
        height = self.page.viewport_size['height']
        for _ in range(60):
            box = locator.bounding_box()
            middle = box['y'] + box['height'] / 2 if box else height / 2
            if 120 < middle < height - 120:
                break
            self.page.mouse.wheel(0, 90 if middle > height / 2 else -90)
            self.page.wait_for_timeout(60)
        locator.scroll_into_view_if_needed()
        self.page.wait_for_timeout(300)

    def point(self, locator):
        self.see(locator)
        box = locator.bounding_box()
        self.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)

    def click(self, locator):
        if self.human:
            self.point(locator)
            self.think(0.2, 0.6)
        locator.click()

    def type(self, locator, words):
        if self.human:
            self.click(locator)
            locator.press_sequentially(words, delay=random.randint(90, 180))
        else:
            locator.fill(words)


class Board:
    """The board of the round that is open. `pieces` is what the page was sent; places are in stored pixels of the picture."""

    def __init__(self, page, hand, pieces):
        self.page, self.hand = page, hand
        self.pieces = {p['id']: p for p in pieces}
        self.size = pieces[0]['size']
        self.columns = max(p['col'] for p in pieces) + 1
        self.rows = max(p['row'] for p in pieces) + 1
        self.at = {(p['col'], p['row']): p['id'] for p in pieces}
        self.shown = -1

    def middle(self, cell):
        return (cell[0] + 0.5) * self.size, (cell[1] + 0.5) * self.size

    def cell(self, piece_id):
        return self.pieces[piece_id]['col'], self.pieces[piece_id]['row']

    def home(self, piece_id):
        return self.middle(self.cell(piece_id))

    def where(self, piece_id):
        return self.page.evaluate(WHERE, piece_id)

    def placed(self):
        return set(self.page.evaluate(PLACED))

    def settled(self, piece_id):
        """Whether it clicks into place (a moment is given)."""
        try:
            self.page.wait_for_function(IS_PLACED, arg=piece_id, timeout=2000)
            return True
        except PlaywrightTimeout:
            return False

    def tell(self):
        count = len(self.placed())
        if count != self.shown:
            self.shown = count
            print(f'{count} of {len(self.pieces)}', end='\r', flush=True)

    def grab(self, ids):
        return self.page.evaluate(GRAB, list(ids))

    def search(self, look):
        """Nothing could be taken: the scroller is turned on a step. `look` counts the times in a row."""
        if look == 30:  # the app's menu may lie over the last pieces
            self.page.add_style_tag(content='play-helper { visibility: hidden }')
        if look > 80:
            sys.exit('Stuck: a piece cannot be reached with the mouse.')
        self.page.evaluate(SCROLL, self.hand.human)
        self.page.wait_for_timeout(700 if self.hand.human else 300)

    def take(self, piece_id):
        """Where to take hold of this piece: it is looked for in the scroller, and what lies over it is moved away."""
        look = 0
        while True:
            held = self.grab([piece_id])
            if held:
                return held
            over = self.page.evaluate(COVER, piece_id)
            on_top = over and over not in self.placed() and self.grab([over])
            if on_top:
                self.carry(on_top, self.middle((random.randrange(self.columns), random.randrange(self.rows))))
            else:
                self.search(look)
            look += 1
            if look > 80:
                sys.exit('Stuck: a piece cannot be reached with the mouse.')

    def carry(self, held, spot, over=()):
        """Takes what was found by `grab` to `spot`, on the way holding it over the places of `over` (does it fit there?)."""
        self.hand.move(held['x'], held['y'])
        self.hand.think(0.1, 0.3)
        self.page.mouse.down()
        for place in over:
            x, y = self.page.evaluate(ON_SCREEN, list(place))
            self.hand.move(x + held['dx'], y + held['dy'])
            self.hand.think(0.3, 0.9)
        x, y = self.page.evaluate(ON_SCREEN, list(spot))
        self.hand.move(x + held['dx'], y + held['dy'])  # (it was taken this far from its middle)
        self.hand.think(0.1, 0.4)
        self.page.mouse.up()
        self.page.wait_for_timeout(150)
