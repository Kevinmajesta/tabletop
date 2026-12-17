# Casino tables

Roulette and Blackjack are separate minigames. Both work as tokens or invisible click areas. Each table has four player seats; the DM runs the dealer controls and cannot take a player seat. Players select one of their own characters before sitting down.

Wagers debit that character's GP immediately. No chip balance is created. Clear/leave during betting refunds the wager; after betting closes the player must finish the round. The DM can cancel and refund all outstanding wagers, or stand for an unavailable blackjack player. Closing the dialog or disconnecting preserves the seat and wager. Deleting the token refunds outstanding wagers. Character wallet edits/deletion and scene deletion are blocked while the affected wagers are outstanding. Winning payouts change the character revision and return to the same wallet. Odd-GP natural blackjack returns use 5 SP for half a GP.

Roulette uses a single-zero 37-pocket wheel. Supported wagers: straight numbers, red/black, odd/even, low/high, dozens and columns. Zero loses outside wagers; no la partage/en prison. Server randomness selects the result after the DM closes betting. Settlement occurs after ten seconds on the server and recovers from persisted deadlines on restart. The wheel slows gradually while the ball drops from the outer track and rattles into its pocket; the final result and winning fields appear at settlement.

Blackjack uses six freshly shuffled decks per round, a dealer hole card, blackjack peek, S17, 3:2 naturals, 1:1 ordinary wins and pushes. Hit/stand/double/split are supported. Equal ranks may split to four hands; split aces receive one card each. Split 21 is not a natural. No insurance or surrender. The shoe is never sent to clients, and the dealer hole card stays hidden even from the DM until the reveal begins. A server-timed opening deal staggers cards around all occupied seats. Hit, double and split cards slide in and flip before more play is allowed. Dealer play pauses before flipping the hole card, draws additional cards one at a time, and settles gold only after the final reveal. Timelines persist across reconnects/restarts and reduced-motion clients skip the visual motion while retaining the same game deadlines.

All wheel and card artwork is original SVG in `src/CasinoTable.tsx`; no downloaded image/font/CDN dependencies.

Rules references consulted:

- [Nevada Gaming Control Board — Roulette](https://prod.gaming.nv.gov/siteassets/content/divisions/enforcement/rules-of-play/Roulette.pdf)
- [PlaySmart / Ontario Lottery and Gaming — The Basics of Blackjack](https://www.playsmart.ca/wp-content/uploads/2024/05/2627-HowTo_Brochure-Blackjack-EN-clean.pdf)

Validation: `node --test tests/casino.test.mjs tests/casino-network.test.mjs tests/casino-ui.test.mjs` after compiling the server.
