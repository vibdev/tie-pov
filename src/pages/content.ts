/** {left} and {right} change places on the left-handed pages: write them so whenever a side is meant.
 * The words on each knot's own page; the moves themselves come from the knot, so they always match the 3D guide */
export interface PageCopy {
  /** knot id in the catalogue */
  id: string;
  /** as people search for it, after "How to tie a" */
  called: string;
  intro: string;
  wear: string;
  /** what goes wrong, and what to do about it */
  fixes: [string, string][];
  /** ids of the knots worth trying next */
  next: string[];
}

export const COPY: PageCopy[] = [
  {
    id: 'four-in-hand', called: 'Four-in-Hand knot',
    intro: 'The Four-in-Hand is the knot to learn first. It is quick, it uses little fabric, and it is meant to sit slightly crooked, so it is hard to get wrong.',
    wear: 'Wear it to work, to school, to an interview or a wedding. The narrow shape suits button-down and narrow collars, and it keeps thick ties, such as wool or knitted ones, from making a huge knot.',
    fixes: [
      ['The tie ends up too long.', 'This knot uses little fabric. Start again with the wide end a few centimetres higher.'],
      ['The knot leans to one side.', 'It should. If you want it even, try the Pratt or the Half Windsor.'],
      ['The knot is loose and baggy.', 'Pull down on the wide end first, then hold the narrow end and slide the knot up.'],
    ],
    next: ['half-windsor', 'pratt', 'kelvin'],
  },
  {
    id: 'oriental', called: 'Oriental knot (simple knot)',
    intro: 'The Oriental, also called the simple knot, has the fewest moves of any necktie knot. The tie starts seam side out, which feels wrong and is right.',
    wear: 'Choose it for a thick tie, or when a tie is too short for you: it leaves more length than any other knot here. It is small, so it looks best in a narrow collar.',
    fixes: [
      ['The seam shows at the end.', 'The tie began the wrong way round. Hang it with the seam facing out before the first move.'],
      ['The tie hangs below your belt.', 'Start with the wide end higher. So few turns leave a lot of length.'],
      ['The knot slips during the day.', 'Tighten it firmly, or add one turn and tie the Kelvin.'],
    ],
    next: ['kelvin', 'four-in-hand', 'pratt'],
  },
  {
    id: 'kelvin', called: 'Kelvin knot',
    intro: 'The Kelvin is a small knot with one more turn than the Oriental. The extra turn gives it a fuller shape. Like the Oriental, it starts seam side out.',
    wear: 'It suits the same collars as a Four-in-Hand, and thin ties that look skimpy in a smaller knot. It is named after the physicist Lord Kelvin.',
    fixes: [
      ['The seam shows at the end.', 'Hang the tie with the seam facing out before the first move.'],
      ['You lose count of the turns.', 'The wide end goes under, over, under, over, and only then up through the neck loop.'],
      ['The front looks creased.', 'Lay the last pass across the front flat before you tuck the tip behind it.'],
    ],
    next: ['oriental', 'four-in-hand', 'nicky'],
  },
  {
    id: 'nicky', called: 'Nicky knot',
    intro: 'The Nicky is an even, medium knot that comes undone by itself: slip the narrow end out and pull, and no knot is left in the tie. It starts seam side out.',
    wear: 'Wear it when you want a tidy triangle without the bulk of a Windsor. It works with most collars. It is a close relative of the Pratt, with a different path behind the knot.',
    fixes: [
      ['It turned into a Pratt.', 'After the first pass through the neck loop, bring the wide end down to your {right} for the Nicky. For the Pratt it goes to your {left}.'],
      ['The seam shows at the end.', 'Hang the tie with the seam facing out before the first move.'],
      ['The triangle is uneven.', 'Snug the knot after the pass through the neck loop, before you wrap the front.'],
    ],
    next: ['pratt', 'half-windsor', 'kelvin'],
  },
  {
    id: 'pratt', called: 'Pratt knot (Shelby knot)',
    intro: 'The Pratt, or Shelby, gives you an even triangle in fewer moves than a Half Windsor. It starts seam side out. The news anchor Don Shelby made it famous.',
    wear: 'A good everyday knot for work and interviews. It suits most collars, and because it uses little fabric it is kind to tall people and short ties.',
    fixes: [
      ['The seam shows at the end.', 'Hang the tie with the seam facing out before the first move.'],
      ['The tie ends up too long.', 'It uses less fabric than a Windsor. Start with the wide end higher.'],
      ['The knot is lopsided.', 'Pull the wide end snug after it goes through the neck loop, then wrap the front.'],
    ],
    next: ['nicky', 'half-windsor', 'four-in-hand'],
  },
  {
    id: 'half-windsor', called: 'Half Windsor knot',
    intro: 'The Half Windsor is an even triangle of medium size. It goes through the neck loop on one side only, which makes it quicker and slimmer than the full Windsor.',
    wear: 'If you want one knot for interviews, the office and weddings, this is a safe choice. It works with almost any collar and with ties of light or medium weight.',
    fixes: [
      ['The tie ends up too short.', 'It uses more fabric than a Four-in-Hand. Start with the wide end lower.'],
      ['The knot is lopsided.', 'Tighten a little after each move instead of all at once at the end.'],
      ['The knot is too bulky.', 'The tie is probably thick. Use a Pratt or a Four-in-Hand for that one.'],
    ],
    next: ['windsor', 'pratt', 'four-in-hand'],
  },
  {
    id: 'windsor', called: 'Windsor knot (full or double Windsor)',
    intro: 'The Windsor, also called the full or double Windsor, is the big even triangle. It goes through the neck loop on both sides, so both shoulders of the knot match.',
    wear: 'It is for formal days and wide, spread collars, which leave room for it. Use a tie of light or medium weight: a thick one makes the knot enormous.',
    fixes: [
      ['The tie ends up too short.', 'This is the usual trouble, since the knot uses so much fabric. Start with the narrow tip higher and the wide end lower.'],
      ['The knot pushes the collar open.', 'Choose a wider collar or a thinner tie, or tie a Half Windsor.'],
      ['One side is fatter than the other.', 'Pull the wide end snug each time it comes through the neck loop.'],
    ],
    next: ['half-windsor', 'plattsburgh', 'pratt'],
  },
  {
    id: 'st-andrew', called: 'St. Andrew knot',
    intro: 'The St. Andrew sits between a Half Windsor and a full Windsor in the number of moves. It is a medium knot with a slight lean, and it starts seam side out.',
    wear: 'Wear it when a Four-in-Hand looks too thin but a Windsor looks too stiff. It suits ordinary and slightly spread collars, and ties of light weight.',
    fixes: [
      ['The seam shows at the end.', 'Hang the tie with the seam facing out before the first move.'],
      ['The tie ends up too short.', 'It has a lot of turns, so it needs fabric. Start with the wide end lower.'],
      ['You lose your place.', 'Say each move aloud, or play the 3D guide one move at a time.'],
    ],
    next: ['half-windsor', 'windsor', 'plattsburgh'],
  },
  {
    id: 'plattsburgh', called: 'Plattsburgh knot',
    intro: 'The Plattsburgh is a broad, even knot shaped like a cone: wide at the top and narrow at the bottom. Thomas Fink and Yong Mao, who worked out the 85 ways to tie a tie, gave it its name.',
    wear: 'It is a knot people notice. Give it a wide spread collar and a thin tie. It starts seam side out.',
    fixes: [
      ['The cone does not open up.', 'Do not over-tighten the passes through the neck loop. They make the wide top.'],
      ['The seam shows at the end.', 'Hang the tie with the seam facing out before the first move.'],
      ['The tie ends up too short.', 'Start with the wide end lower. This knot uses a lot of fabric.'],
    ],
    next: ['windsor', 'st-andrew', 'half-windsor'],
  },
  {
    id: 'bow-tie', called: 'bow tie',
    intro: 'A bow tie is tied like the bow on a shoe, only at your throat and where you cannot see it well. Expect a few tries. A slightly uneven bow shows that you tied it yourself.',
    wear: 'Black for black tie, any other colour for a wedding or a party. You need a self-tie bow tie, not one that is already sewn into a bow.',
    fixes: [
      ['The bow twists upright.', 'Both loops must be folded the same way up. Undo the second one and fold it again.'],
      ['You cannot find the gap for the last move.', 'It is behind the front loop, under the band in the middle. Open it with a finger first.'],
      ['One wing is bigger.', 'Pull the folded ends, not the loose tips, a little at a time until they match.'],
    ],
    next: ['four-in-hand', 'half-windsor', 'windsor'],
  },
];

export const LEFTY: PageCopy = {
  id: 'four-in-hand', called: 'tie left-handed',
  intro: 'Most instructions assume your right hand does the work, so a left-hander has to swap every side in their head. Here it is done for you: the wide end starts on your left, and your left hand carries it.',
  wear: 'These steps make a Four-in-Hand, the best knot to learn first. The 3D guide has a left-handed setting for all ten knots, under Settings. The finished tie looks the same as anyone else\'s, except that a crooked knot leans the other way.',
  fixes: [
    ['A video or diagram shows the opposite side.', 'It was made for right-handers. Swap every left and right, or stay with a left-handed guide.'],
    ['The tie ends up too long.', 'Start again with the wide end a few centimetres higher.'],
    ['It still feels awkward.', 'Many left-handers tie the right-handed way, and that is fine. Try both and keep the easier one.'],
  ],
  next: COPY.map((c) => c.id).filter((id) => id !== 'four-in-hand'),
};
