# UNO No Mercy

Create **UNO No Mercy** from the minigame menu, or connect it to an invisible click area. The DM selects the participants in the table lobby, including themselves if desired, then uses **Shuffle & deal**. Every selected player receives seven cards. Starting a hand opens the table for participants through the existing declaration mechanism.

The implementation follows the core [Mattel Show ’em No Mercy rule sheet](https://service.mattel.com/instruction_sheets/HVW18-Eng.pdf), using the 168-card composition listed in [this deck breakdown](https://ruthlessgame.com/rules/cheat-sheet). It includes ascending draw stacks, mandatory 7 swaps and 0 passing, draw-until-playable, colored Draw Four, Discard All, Skip Everyone, Wild Reverse Draw Four, Wild Draw Six/Ten, Color Roulette, and elimination at 25 cards. It plays a single hand, without optional tournament scoring or expansion-pack cards.

Official table size is 2–6. This app also supports larger parties, up to 100 selected room members; one complete deck is added for every six participants. This extension is identified in the lobby. The initial dealer is chosen randomly; the next seat starts clockwise. Initial action cards are ignored until a number card appears. A final card wins immediately, including 0 or 7; this resolution is stated in the in-game rules.

Click **UNO!** when down to one card, and announce it over voice. The button broadcasts the call, displays a shared announcement, and optionally plays the browser's synthesized “UNO!” voice. It does not record or recognize microphones. Other active players can use **Catch …** before the next successful turn action; the server decides the call/catch race. Caught players draw two cards. Animations leave a short interaction window before the next move. One-card hands received through a swap/pass must be announced again.

Each participant receives only their own hand. The DM sees only their own hand if playing, and no hands when spectating. Draw order, retired cards and opponents' card identifiers are never in the public projection. Roulette cards are public because that action reveals them. Random card identifiers do not encode their face. The server validates turn, round, version, hand ownership, choices and animation completion.

Cards and turn state persist through reconnects and server restarts. The DM can forfeit an absent player's seat without resetting other hands, or return the entire table to the lobby. Party-member deletion and identity reclaim preserve the ongoing game. Eliminated cards are set aside and recycled only when the draw pile needs replenishing; its top discard stays in place.

Card art is original inline SVG. Motion uses CSS transforms/opacity and a short-lived client timer; there are no card GIFs, external artwork downloads or additional rendering dependencies. Reduced-motion preferences disable visual motion while preserving server timing and rules.
