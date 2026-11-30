# How scripts/self-play.py puts a puzzle together with --human: as a person does, who does not know at once where a piece goes. The corners first; the other border pieces are raked out along their
# sides and then put in one by one; the inside is built in small groups of neighbours, gathered and joined somewhere else and then carried to their place. Pieces are held over wrong places, and now
# and then put down there. (Where a piece belongs is known to the script all along: it only looks as if it is searched for.)
import random
import sys

MISS = 0.15  # how far off a cell a piece lies that is put down roughly, as a share of its side
BLOCK = (3, 2)  # the pieces of a group, across and down


class Person:
    def __init__(self, board):
        self.board, self.hand = board, board.hand

    def doubt(self):
        """How unsure: much to begin with, when there is much to choose between."""
        return 0.1 + 0.5 * (1 - len(self.board.placed()) / len(self.board.pieces))

    def elsewhere(self, piece_id):
        """A cell near its own that is not its own: a place to try."""
        board = self.board
        col, row = board.cell(piece_id)
        near = [(c, r) for c in range(col - 2, col + 3) for r in range(row - 2, row + 3) if 0 <= c < board.columns and 0 <= r < board.rows and (c, r) != (col, row)]
        return board.middle(random.choice(near))

    def rough(self, x, y):
        side = self.board.size * MISS
        return x + random.uniform(-side, side), y + random.uniform(-side, side)

    def glance(self):
        """The pointer rests on a piece or two while thinking."""
        if random.random() < 0.2:
            for other in random.sample(list(self.board.pieces), min(2, len(self.board.pieces))):
                held = self.board.grab([other])
                if held:
                    self.hand.move(held['x'], held['y'])
                    self.hand.think(0.2, 0.7)

    def drop(self, piece_id, spot, over=()):
        self.hand.think(0.3, 1.4)
        self.glance()
        self.board.carry(self.board.take(piece_id), spot, over)
        self.board.tell()

    def put_home(self, piece_id):
        """To its place: with doubt, so it is held over other places first, or even put down at one."""
        board = self.board
        for attempt in range(4):
            if piece_id in board.placed():
                return
            over = []
            if attempt == 0 and random.random() < self.doubt():
                over = [self.elsewhere(piece_id) for _ in range(random.randint(1, 2))]
                if random.random() < 0.3:
                    self.drop(piece_id, self.elsewhere(piece_id))  # put down: it does not fit there
                    self.hand.think(0.5, 1.5)
            self.drop(piece_id, board.home(piece_id), over)
            if board.settled(piece_id):
                board.tell()
                return
        col, row = board.cell(piece_id)
        sys.exit(f'The piece in column {col + 1}, row {row + 1} does not click into place.')

    def frame(self):
        """The border: the corners, then the others raked out along their sides, then put in going round."""
        board = self.board
        right, bottom = board.columns - 1, board.rows - 1
        round_it = ([(c, 0) for c in range(right + 1)] + [(right, r) for r in range(1, bottom + 1)] +
                    [(c, bottom) for c in range(right - 1, -1, -1)] + [(0, r) for r in range(bottom - 1, 0, -1)])
        corners = [(0, 0), (right, 0), (right, bottom), (0, bottom)]
        for cell in random.sample(corners, 4):  # two flat sides: a corner is known at once
            self.put_home(board.at[cell])
        edges = [cell for cell in round_it if cell not in corners]
        for col, row in random.sample(edges, len(edges)):
            # the flat side says which side it belongs to, not where on it: somewhere along that side, a little way in
            inward = random.uniform(0.8, 1.2)
            if row in (0, bottom):
                spot = (col + random.uniform(-2, 2), row + (inward if row == 0 else -inward))
            else:
                spot = (col + (inward if col == 0 else -inward), row + random.uniform(-2, 2))
            self.drop(board.at[(col, row)], board.middle((min(max(spot[0], 0), right), min(max(spot[1], 0), bottom))))
        for cell in edges:
            self.put_home(board.at[cell])

    def groups(self):
        """The cells of the inside in blocks of neighbours, those by the frame first; in a block each cell touches one before it."""
        board = self.board
        blocks = []
        for top in range(1, board.rows - 1, BLOCK[1]):
            for left in range(1, board.columns - 1, BLOCK[0]):
                blocks.append([(c, r) for r in range(top, min(top + BLOCK[1], board.rows - 1)) for c in range(left, min(left + BLOCK[0], board.columns - 1))])
        depth = lambda block: min(min(c, r, board.columns - 1 - c, board.rows - 1 - r) for c, r in block)
        return sorted(blocks, key=lambda block: (depth(block), random.random()))

    def workplace(self, block):
        """How many cells (across, down) from its place a group is built: where little lies finished, or None when there is no room."""
        board = self.board
        taken = board.placed()
        cols, rows = [c for c, _ in block], [r for _, r in block]
        shifts = [(dx, dy) for dx in range(-min(cols), board.columns - max(cols)) for dy in range(-min(rows), board.rows - max(rows)) if abs(dx) + abs(dy) >= 2]
        if not shifts:
            return None
        busy = lambda shift: sum(board.at[(c + shift[0], r + shift[1])] in taken for c, r in block)
        return random.choice(sorted(shifts, key=lambda shift: (busy(shift), random.random()))[:3])

    def group(self, block):
        """Gathers the pieces of a block, joins them to each other away from their place, and carries the group home."""
        board = self.board
        ids = [board.at[cell] for cell in block if board.at[cell] not in board.placed()]
        shift = self.workplace(block) if len(ids) > 1 else None
        if shift:
            work = {(c + shift[0], r + shift[1]) for c, r in block}
            taken = board.placed()
            # gathered round the place where they are put together, in no order (never on the piece's own cell, where it would click in)
            around = sorted((cell for cell in board.at if cell not in work),
                            key=lambda cell: (board.at[cell] in taken, min(max(abs(cell[0] - c), abs(cell[1] - r)) for c, r in work), random.random()))
            for piece_id in random.sample(ids, len(ids)):
                spot = next((cell for cell in around if cell != board.cell(piece_id)), None)
                if spot:
                    around.remove(spot)
                    self.drop(piece_id, self.rough(*board.middle(spot)))
            first = ids[0]
            home_x, home_y = board.home(first)
            self.drop(first, (home_x + shift[0] * board.size, home_y + shift[1] * board.size))
            for piece_id in ids[1:]:
                at_x, at_y = board.where(first)  # next to the first, as they lie in the picture
                x, y = board.home(piece_id)
                fits = (at_x + x - home_x, at_y + y - home_y)
                tried = [(fits[0] + random.choice((-1, 1)) * board.size, fits[1])] if random.random() < self.doubt() else []
                self.drop(piece_id, fits, tried)
            self.put_home(random.choice(ids))  # the group goes with the piece that is taken
        for piece_id in ids:
            self.put_home(piece_id)


def solve_like_a_person(board):
    person = Person(board)
    board.hand.think(2.0, 4.0)  # looks at the board first
    person.frame()
    for block in person.groups():
        person.group(block)
    for piece_id in board.pieces:  # what is left
        person.put_home(piece_id)
    print()
