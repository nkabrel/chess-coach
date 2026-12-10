// A small, original teaching library. Each tag the explainer emits maps to a concept card.

export interface Concept {
  id: string;
  title: string;
  icon: string;
  what: string;
  spot: string[]; // checklist for spotting it at the board
  habit: string; // one habit to build
  theory?: string; // deeper background
}

export const CONCEPTS: Record<string, Concept> = {
  hanging_piece: {
    id: 'hanging_piece',
    title: 'Loose pieces',
    icon: '⚠︎',
    what: 'A piece is "loose" when it is attacked more often than it is defended, or not defended at all. Most club games are decided by a loose piece, not by deep strategy.',
    spot: [
      'Count attackers and defenders on the square you are moving to.',
      'Ask what the piece you are moving was defending before.',
      'Pieces on the same diagonal or file as an enemy queen or bishop deserve a second look.',
    ],
    habit: 'Before you let go of a piece, run a quick "blunder check": can anything capture it, and what did it stop guarding?',
    theory:
      'Strong players run a quick safety scan before every move. Coaches often call it the "blunder check": for every piece, ask whether it is defended, and by what. A useful rule of thumb from John Nunn: "loose pieces drop off" (LPDO). Pieces that are unprotected don\'t need to be lost right away, but they are the raw material for almost every tactic: forks, double attacks and discovered attacks all work best against loose pieces.',
  },
  ignored_threat: {
    id: 'ignored_threat',
    title: "Your opponent's threat",
    icon: '◎',
    what: "Every move your opponent makes has a purpose. If you play your own plan without asking what they want, you will walk into the same punches again and again.",
    spot: [
      "After each opponent move, ask: what does this move attack now?",
      'Look at checks, captures and threats for your opponent first, then for yourself.',
      'If you are unsure, imagine you could pass: what would they play?',
    ],
    habit: 'Start every think with "What does my opponent want?" before "What do I want?"',
    theory:
      'This is called "prophylactic thinking": asking what your opponent wants before you pursue your own plan. A simple routine is to imagine your opponent could move twice in a row: what would they do? If that idea hurts, deal with it first. Many club players lose more games to unanswered threats than to anything they themselves misjudged.',
  },
  fork: {
    id: 'fork',
    title: 'Forks & double attacks',
    icon: '⑂',
    what: 'A fork is one piece attacking two targets at once. Your opponent can only save one. Knights are the classic forking piece because their jumps are easy to overlook.',
    spot: [
      'Look for two valuable enemy pieces (or the king) a knight\'s jump apart from a single square.',
      'Unprotected pieces are ideal fork targets, even if they are cheaper.',
      'Checks combined with an attack on another piece are the most forcing forks.',
    ],
    habit: 'When pieces are on the same colour, or a knight\'s distance apart, check for a forking square.',
    theory:
      'Forks are a type of double attack: one move creates two threats, and the opponent can only parry one. The best forks include a check, because then the opponent has no time to deal with the other target. Batteries (a queen lined up behind a bishop, for example) can also create double attacks, since two pieces aim at the same target. Classic forking squares for knights are the ones that attack the king, queen and rooks at once (c7/f7 for White, c2/f2 for Black).',
  },
  pin: {
    id: 'pin',
    title: 'Pins',
    icon: '📌',
    what: 'A pin happens when a piece cannot move because a more valuable piece (often the king) stands behind it on the same line. A pinned piece is a weak defender and an easy target.',
    spot: [
      'Line up a bishop, rook or queen with the enemy king or queen, with exactly one piece in between.',
      'Attack the pinned piece again, often with a pawn: it cannot run away.',
      'Remember: a piece pinned to the king also stops defending what it guarded.',
    ],
    habit: 'Notice when your king and queen share a line with an enemy slider. Unpin early.',
    theory:
      'An absolute pin (against the king) means the pinned piece legally cannot move. A relative pin (against the queen or a rook) means moving it loses material. Pinned pieces are bad defenders, so the standard technique is to pile up on the pinned piece, often with a pawn. To break a pin, you can interpose, move the piece behind it, or counterattack the pinning piece.',
  },
  skewer: {
    id: 'skewer',
    title: 'Skewers',
    icon: '⟶',
    what: 'A skewer is a reverse pin: you attack a valuable piece, it has to move, and the piece behind it is lost.',
    spot: [
      'Kings and queens on the same line as another piece of theirs.',
      'Rooks and queens on open files and long diagonals.',
      'In endgames, checks from a distance often set up skewers.',
    ],
    habit: 'Keep your king and your big pieces off shared lines when enemy sliders are around.',
    theory:
      "Skewers are especially common in endgames with rooks and queens, where long-range checks force the king to step aside and expose the piece behind. They're also why kings and queens shouldn't line up on the same file or diagonal in front of enemy rooks and bishops.",
  },
  discovered_attack: {
    id: 'discovered_attack',
    title: 'Discovered attacks',
    icon: '◐',
    what: 'When one piece moves out of the way, the piece behind it starts attacking. Two threats come from one move, which makes this one of the strongest tactics.',
    spot: [
      'Your bishop, rook or queen aims through one of your own pieces at something valuable.',
      'Move the front piece with a threat of its own (a check or a capture).',
      'Discovered checks are the most powerful version: the moving piece can go anywhere.',
    ],
    habit: 'Look for lines where your own piece is blocking your other piece. That\'s a loaded gun.',
    theory:
      'The front piece is free to go anywhere with its own threat while the piece behind it delivers the second blow. A discovered check is the strongest version, since the opponent must answer the check. A double check, where both pieces give check, can only be answered by moving the king. Masters create these setups deliberately by lining a bishop or rook up behind one of their own pieces.',
  },
  removing_defender: {
    id: 'removing_defender',
    title: 'Removing the defender',
    icon: '⛨',
    what: 'If one piece is holding everything together, capture or chase it away, and what it guarded falls.',
    spot: [
      'Find a target, then ask: what defends it?',
      'Can that defender be captured, attacked or deflected with tempo?',
      'Overloaded defenders guard two things at once. Hit one of them.',
    ],
    habit: 'For every target, name its defenders. The weakest link is usually the defender, not the target.',
    theory:
      'Also called "undermining" or "deflection". The method is: find the target, list its defenders, then eliminate the most important one by capturing it, chasing it away, or luring it elsewhere. An overloaded defender (one piece guarding two things) is the ideal victim: attack one of its duties and the other falls.',
  },
  back_rank: {
    id: 'back_rank',
    title: 'Back-rank weakness',
    icon: '▁',
    what: 'A king stuck behind its own unmoved pawns can be mated by a single rook or queen on the back rank.',
    spot: [
      'Your king is castled and the three pawns in front have not moved.',
      'Your rooks have left the back rank, or they are overloaded.',
      'Enemy heavy pieces have access to an open file.',
    ],
    habit: 'When the position is calm, make "luft": push h3/h6 to give your king an escape square.',
    theory:
      'Back-rank mates happen when the castled king is boxed in by its own three pawns and a rook or queen reaches the first rank. Prevention is cheap: a single "luft" move like h3 or h6 gives the king an escape square. When attacking, look for decoys that drag the defending rook off the back rank.',
  },
  king_safety: {
    id: 'king_safety',
    title: 'King safety',
    icon: '♔',
    what: 'Pawn moves in front of your king create holes that never heal. Open lines towards your king invite attacks.',
    spot: [
      'Count the pawns still sheltering your king.',
      'Count enemy pieces that can reach the squares around your king.',
      'Be extra careful pushing g- and h-pawns in front of your castled king.',
    ],
    habit: 'Before advancing a pawn in front of your king, ask what squares it stops guarding.',
    theory:
      'King safety is about three things: the pawn shield (unmoved pawns in front of the king), open lines (files and diagonals leading to the king), and attackers versus defenders nearby. A classic guideline is not to push pawns in front of your own castled king without a concrete reason. If kings are castled on opposite sides, pawn storms become the standard plan.',
  },
  pawn_structure: {
    id: 'pawn_structure',
    title: 'Pawn structure',
    icon: '♙',
    what: 'Pawns cannot move backwards, so every pawn move is a long-term decision. Isolated and doubled pawns are often targets for the rest of the game.',
    spot: [
      'An isolated pawn has no friendly pawns on the files next to it.',
      'Doubled pawns stand on the same file.',
      'Squares in front of weak pawns make great outposts for enemy pieces.',
    ],
    habit: 'When you have a choice of recapture, prefer the one that keeps your pawns connected.',
    theory:
      "Pawns are the skeleton of the position: they decide where pieces can go. Weaknesses include isolated pawns (no neighbours to protect them), doubled pawns (hard to use and to defend), backward pawns (they can't advance safely), and holes (squares no pawn can ever guard). Philidor's old maxim holds: pawns are the soul of chess.",
  },
  passed_pawn: {
    id: 'passed_pawn',
    title: 'Passed pawns',
    icon: '⇡',
    what: 'A passed pawn has no enemy pawns in front of it or on the files next to it. It can tie down enemy pieces, and in endgames it often decides the game.',
    spot: [
      'Count enemy pawns on the three files in front of your pawn.',
      'Blockade enemy passed pawns with a piece directly in front of them, ideally a knight.',
      'Rooks belong behind passed pawns: yours or theirs.',
    ],
    habit: '"Passed pawns must be pushed", but only when they are supported.',
    theory:
      'Aron Nimzowitsch said passed pawns have a "lust to expand". The right reaction is to blockade them, ideally with a knight, which works well in front of a pawn. The attacking side\'s rook belongs behind the passed pawn: its own or the opponent\'s (the Tarrasch rule). Connected passed pawns side by side are often stronger than a whole piece.',
  },
  development: {
    id: 'development',
    title: 'Development & castling',
    icon: '⇧',
    what: 'In the opening, every move should bring a new piece into play or fight for the centre. Castling early keeps your king safe and connects your rooks.',
    spot: [
      'Count your undeveloped minor pieces.',
      "Avoid moving the same piece twice or grabbing pawns while you're behind in development.",
      'If the centre is opening, castle now.',
    ],
    habit: 'Aim to castle and develop your knights and bishops within your first 10 moves.',
    theory:
      "The opening is a race to get your pieces out. Classic opening principles: control the centre with pawns and pieces, develop knights before bishops, castle early, don't move the same piece twice without reason, don't bring the queen out early, and connect your rooks. Every tempo counts: the side that develops faster often gets the initiative.",
  },
  activity: {
    id: 'activity',
    title: 'Piece activity',
    icon: '✦',
    what: 'A piece is only as good as the squares it controls. Active pieces create threats; passive pieces just watch.',
    spot: [
      'Find your worst piece: the one that controls the fewest squares.',
      'Rooks want open files; knights want outposts; bishops want open diagonals.',
      'Trade your bad pieces for their good ones.',
    ],
    habit: 'When no tactics are available, improve your worst piece.',
    theory:
      'Activity is how many useful squares your pieces control. A good plan in quiet positions is to identify your worst piece and improve it. Knights want outposts (squares no enemy pawn can attack), bishops want open diagonals, rooks want open files and the 7th rank. Trading your bad pieces for their good ones is another way to gain activity.',
  },
  conversion: {
    id: 'conversion',
    title: 'Converting an advantage',
    icon: '✓',
    what: 'Winning positions are lost when we relax. Once you are ahead, cut out the counterplay first, then trade pieces (not pawns) and simplify.',
    spot: [
      "Before cashing in, check your opponent's checks and threats.",
      'When ahead in material, trade pieces, not pawns.',
      "Don't hurry: there's no bonus for winning quickly.",
    ],
    habit: 'When you are winning, spend the extra seconds on a safety check before every move.',
    theory:
      "Converting an advantage is a skill of its own. Guidelines: stop counterplay first, trade pieces (not pawns) when ahead in material, create a second weakness when one isn't enough, and don't rush. Many games are lost from winning positions because a player relaxed and missed a single check or threat.",
  },
  material: {
    id: 'material',
    title: 'Counting material',
    icon: '±',
    what: 'Pawn 1, knight 3, bishop 3, rook 5, queen 9. Before starting or allowing exchanges, count where the sequence ends.',
    spot: [
      'List all captures on a square, cheapest attacker first, and add up the result.',
      'Watch for "in-between" moves (checks) that break the expected sequence.',
    ],
    habit: 'Count captures to the end, not just the first trade.',
    theory:
      'Standard values (pawn 1, knight 3, bishop 3, rook 5, queen 9) are a guide, not law: activity, king safety and structure can be worth more. To work out an exchange, use the static exchange method: list all attackers and defenders of the square, capture with the cheapest piece first, and see who comes out ahead. Watch for in-between moves (zwischenzug) that break the sequence.',
  },
  checkmate: {
    id: 'checkmate',
    title: 'Mating patterns',
    icon: '♛',
    what: 'Many mates follow a small set of patterns: back-rank mate, smothered mate, queen-and-bishop on h7, and so on. Spotting them is mostly pattern recognition.',
    spot: [
      'Always look at every check you can give, even the ones that look silly.',
      'Count the squares the enemy king can flee to.',
    ],
    habit: 'Checks, captures, threats: in that order, for both sides.',
    theory:
      "Knowing mating patterns by name speeds up calculation: back-rank mate, smothered mate (a knight mates a king boxed in by its own pieces), Anastasia's mate, Arabian mate (rook plus knight), and the Greek gift sacrifice (Bxh7+). Strong players look at every check, even ones that seem silly. That's how they find these patterns.",
  },
  positional: {
    id: 'positional',
    title: 'Quiet improvement',
    icon: '∿',
    what: 'Not every mistake is tactical. Sometimes a move just gives your opponent time to make their position better.',
    spot: [
      'Ask: what is my plan, and does this move serve it?',
      "Ask: what is my opponent's best piece, and can I trade it or restrict it?",
    ],
    habit: "Every move should either fix a weakness, improve a piece, or make a threat.",
    theory:
      "When there are no tactics, play according to the position's needs. Steinitz's principle: the side with the advantage must attack, or the advantage disappears. The side without it should defend and look for counterplay. Ask which pieces are badly placed, which pawns are weak, and where the play is: kingside, queenside or centre.",
  },
  attack: {
    id: 'attack',
    title: 'Attacking the king',
    icon: '⚔︎',
    what: 'Bring more attackers than they have defenders, open lines towards the king, and remove the pawn shield.',
    spot: ['Count your attackers vs their defenders near the king.', 'Pawn storms work best when kings are castled on opposite sides.'],
    habit: 'Before attacking, bring one more piece.',
    theory:
      'Successful attacks follow a recipe: bring more attackers than they have defenders, open lines (files and diagonals) towards the king, and remove or deflect key defenders. Attacks often need a pawn lever, such as h4-h5 or f4-f5, to open lines. If the centre is unstable, deal with it first: flank attacks are usually best met by counterplay in the centre.',
  },
  centre: {
    id: 'centre',
    title: 'The centre',
    icon: '✛',
    what: 'Pieces in the centre reach both sides of the board. Controlling d4, e4, d5 and e5 gives you more space and more options.',
    spot: ['Count how many of your pieces and pawns hit the four central squares.'],
    habit: 'In the opening, every move should fight for the centre or develop a piece.',
    theory:
      'Central squares give pieces maximum reach. There are two ways to fight for the centre: occupy it with pawns (classical), or control it from a distance with pieces and break it down later (hypermodern). Either way, an opponent who gives you the centre for free usually pays for it later.',
  },
  defence: {
    id: 'defence',
    title: 'Defence',
    icon: '⛨',
    what: 'Good defence means seeing the threat early and solving it with the least concession possible.',
    spot: ['Can you block, capture the attacker, or move the target?', 'Prefer a defending move that also improves a piece.'],
    habit: 'Defend actively: counter-threats are the best defence.',
    theory:
      "Good defence is active: counterattacks, trades that relieve pressure, and moving pieces towards the threatened sector. Lasker's tip is to make the move that gives your opponent the most problems, even when defending. Sometimes the best defence is to give back material and simplify into a safe position.",
  },
};

export function conceptFor(tag: string): Concept | undefined {
  return CONCEPTS[tag.replace(/^missed_/, '')];
}

export function tagLabel(tag: string): string {
  const c = conceptFor(tag);
  const base = c?.title ?? tag.replace(/_/g, ' ');
  return tag.startsWith('missed_') ? `Missed: ${base.toLowerCase()}` : base;
}

/** Tags that describe a consequence rather than a cause; not useful as a training focus. */
export const CONSEQUENCE_TAGS = new Set(['material', 'positional', 'missed_material', 'missed_positional']);
