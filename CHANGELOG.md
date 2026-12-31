# What's new in Polytour

Player-facing updates, newest first. These notes describe changes merged into
the game; open pull requests are not included. Versions and dates identify the
application updates, independently of GitHub tags or release publication.

## [Unreleased]

## [0.12.0] - 2026-12-31

### Added

- The whole game can now be played in German, Spanish and Italian, as well as in
  French and English. It opens in the language of your browser, and you can
  change it in the settings, even during a match. Everybody in a room can use a
  different language.

### Changed

- The language is now chosen from a list, where each language has its own name.

### Fixed

- The orange frame around a space you looked at goes away when you close its
  card. It used to stay on the board until you looked at another space.
- With the Toaster graphics, the pawns no longer cover the panels opened over
  the board, such as your room and the game log. They used to hide some of their
  buttons.
- With the Toaster graphics, the board of the home page and of the lobby keeps its
  shape on a wide screen. It used to stretch across the whole window.
- On a small phone, the names of the bots a friend can replace are no longer cut
  to one letter.

## [0.11.3] - 2026-12-27

### Changed

- When the room leader turns Streamer on, the room code is now hidden on every player's
  screen, not only on theirs. Everyone can still hold the eye button to see it, and your
  own Streamer choice stays as it was for your other rooms.

### Fixed

- Asking for a pause, or accepting one, no longer fails when somebody plays at the
  same moment.
- On a television whose page was reloaded during a pause, the button that resumes the
  match now always appears when the last phone leaves.
- In a browser put in full screen with F11, the "Full screen" button of the video settings
  and of TV mode seemed to do nothing. It now tells you which key leaves it, because a
  page cannot do that itself.
- On iPhone and iPad, the "Board center" title of the home page no longer runs off the
  right edge of the screen.

## [0.11.2] - 2026-12-26

### Fixed

- iPhones and iPads now play the music and the sound effects, with the board as
  well as in TV mode.
- The loudspeaker that mutes the game is now among the tools of a match on a
  phone, behind the three dots.

## [0.11.1] - 2026-12-25

### Changed

- The music now plays like a radio: everyone hears the same piece at the same moment, in
  your room and in every other one. If you join late, reload the page or turn the sound
  back on, you land where the others are.
- The dice, the pawns and the money move more smoothly on a computer: the board is now
  drawn at every refresh of the screen while they move, instead of every other one.
- The 3D board asks less of the graphics card for the same picture, a little on High and
  much less on Low and Potato PC.
- The game stops for a shorter time when a turn passes and when a purchase card opens.
- Coming back to the game loads faster: your browser keeps what has not changed.
- When nothing has happened at the table for 20 minutes, the game no longer keeps the
  screen on. The next move keeps it on again.
- In front of a television, any player can now close a card or an announcement for
  everybody, once it has been shown for a moment, with "Skip" on their phone or with OK on
  the remote. Dice, moves and the opening wheel still play in full.
- In TV mode, phones now play the music and the sound effects too. To mute them, open the
  pause menu and tap the speaker at its top left. The volumes are in its settings.
- The music of the phones joins that of the television within a second or two, even when
  the television starts a piece late.
- A room opened in TV mode now gives 60 seconds for each choice instead of 30, the time to
  look up at the board, then down at your phone. The leader can still change it.
- When everybody plays with a television and phones, bots also answer sooner after a card
  is skipped.
- When the last connected player leaves, the game pauses at once, on the television too.
  If somebody is back within a minute, it goes on by itself with the time that was left;
  after that, one tap resumes it.
- The piece of a player who is offline or away now stays upright in duller colours,
  instead of lying on its side. A bankrupt player's piece also stands upright, in dark grey.

### Fixed

- On a television, the prices and the names of the spaces no longer turn pale for an
  instant, the dice keep their dots when they change colour, and the houses no longer sink
  into the board.
- During a game, the screen saver of a television should no longer start on its own.
- On a television with an older browser, the check mark of a sale has its right size again.
- The game no longer pauses for an instant when the first championship starts.
- On a television, the music should no longer cut out and come back in short bursts.
  Pieces now follow each other with a short silence, and if the television stops the
  music, it starts again by itself after a few seconds.
- In front of a television, the opening wheel always turns in full, even when the board is
  slow to load, and the phones no longer name the first player before it stops. They also
  wait for the television before giving the result of a throw or a card.
- On a television, the board should no longer fall apart for an instant: money, the
  stadium, houses, pawns and spaces should stay in place. A shadow may still flicker
  briefly.

## [0.11.0] - 2026-12-25

### Added

- Show the board on a television. Open `polytour.fun/tv` in its browser, then start a
  new game or type the code of a room. People around it join by scanning the code on screen.
- Use your phone as a controller in front of the television: your choices, your cities and
  your money are on your phone, and the board stays on the big screen.
- Play a whole game on your phone, in portrait or landscape, wherever you are. After it was
  locked, closed or changed networks, it finds its seat again.
- Mix them all in one match: a television, phones, computers, players sharing a screen,
  bots and friends far away.
- Add your phone to your own seat, even during a match: press "TV mode" at the top, then
  scan the code. Your computer and your phone then play for you.
- Turn a computer plugged into a television into the big screen, and answer on your
  phone. If the phone disconnects, the computer takes your answers again.
- With Streamer on, hold a button to show the room code and its QR codes, on a computer, a
  phone or a television. They hide again as soon as you let go.
- If you closed the tab or quit a game that is still running, the home screen offers to
  resume it for 7 days, and you get your own seat back. Typing the room code with the same
  name does it too. On a shared computer, close this offer with its cross so that nobody
  else can take your seat.
- When all the players have left, whether they quit or lost their connection, the game now
  pauses by itself after a minute. It waits for them for 7 days, with all the time that was
  left. Before, its clock kept running and the room could disappear overnight.
- Toaster, a new choice under Potato PC in Settings > Video > Graphics, for the computers
  that Potato PC is still too much for. It swaps the 3D board for a pretty 2D one, and you
  still follow every pawn space by space.
- Every player's net worth (cash and properties) now stays in view on a plate under
  their pawn, for example 7.4 M. Point at the plate for the exact amount.
- The room leader can now choose the pawn of each bot in the lobby, with the button at
  the top left of its card. If another bot has that pawn, the two swap. A pawn chosen by
  a person stays theirs.

### Changed

- The Shield card now protects a property for your next 3 laps. During that time, no
  opponent can buy it out, and no earthquake, power cut, forced sale or land swap can
  target it. Before, it broke on the first attack and did not stop buyouts. Select the
  property to see how many laps are left.
- A helpful card that has nothing to act on now pays you 100 k. For example, Contractor
  or Patron when you have no city to improve, or Earthquake when there is nothing to hit.
- The Grand Tour card now says how much you collect: 1.5 times the salary chosen for the
  room, with both amounts.
- Games and rooms that are already open keep their former Shield and cards. They accept
  televisions and phones too.
- Every animation now always plays, even on computers that ask for fewer of them. The
  Accessibility page and its Reduce motion setting are gone. Only Potato PC and Toaster show
  still pictures instead, and the wheel that draws the first player turns there too.
- The 2D board, also shown when a browser cannot draw in 3D, now shows the dice and tells at
  a glance who owns what: a space takes its owner's color, with its houses or its Hotel, and
  clear marks show festivals, the championship, shields and power cuts.
- With Streamer on, the room stays locked: the leader accepts everyone who joins, and every
  television too.
- The buttons at the top have new icons and shorter names: "TV mode", "Streamer" and
  "Manual".
- On phones and tablets, the view moves closer to the pawn that moves, then comes back to
  the whole board.
- A new Game page in the settings holds Streamer, the board zoom, the view lock and
  Default view. The Video page keeps the graphics, the middle of the board and full
  screen.
- Bots now get a random name when you add them, out of 48, and never one that somebody
  at the table already has.
- The button that changes a pawn now shows a pawn, instead of an arrow that looked like
  "undo".
- There is no longer a daily limit on rooms shared by all players. Each internet
  connection now has its own: 100 rooms at once, then one more every minute. A LAN
  party has plenty, and somebody who spams no longer blocks everyone else.

### Fixed

- With Potato PC and on the 2D board, a move no longer jumps to its result. The dice stay in
  sight and the pawn stands on each space of its way, at the same pace as for the other
  players.
- On a computer that draws the board very slowly, the dice and pawns no longer fall far
  behind the other players.
- When a room no longer exists, the game now says that it has expired and takes you
  back to the home screen, instead of asking you to reconnect.
- At the start of a game, everyone has their own pawn from the very first image. A player
  moved to another corner, or a bot added to complete the table, could show the wrong one
  for a moment.
- A space under the championship news opens its card when you click it, instead of
  doing nothing until the news leaves.
- The pieces now stand up in the pause menu instead of lying on their side.
- With the keyboard, closing the choice of a pawn takes you back to the button you
  used instead of the top of the page.

## [0.10.1] - 2026-12-24

### Changed

- The money you pay to leave the island, host a championship or settle a tax now flies to
  that space on the board. Only the payments of Chance cards still go to the bank on Start.

### Fixed

- The picture of a shared link now follows the game instead of staying an old one.

## [0.10.0] - 2026-12-24

### Added

- Each country has a house of its own: a mansard roof in France, half-timbering in
  Germany, a wooden chalet in Switzerland, curved tiles in Korea and Japan, and more.

### Changed

- All twenty city Hotels are new, finely detailed models: the cathedral in Milan, the
  castle in Naples, the bridge in Porto, the warehouses in Hamburg and all the others.
- Buildings now look like painted wooden pieces, with soft shadows and gold trims, in the
  same light as the pawns. The city cards and the purchase window show the same ones.
- The grand hotel and the landmark of older saved matches have the new look too. Nothing
  changes in their rules.

## [0.9.2] - 2026-12-24

### Added

- Point at the house under a player, or press it, to light up all their
  spaces on the board.
- Hold the "Roll" button to charge your throw: the dice pull back, fly
  higher and leave a longer trail in your color. The whole table sees it, and
  the result stays just as random.
- When a player chooses the target of a card, or sells properties to pay a
  debt, a large announcement tells the whole table what is about to happen.

### Changed

- Every Chance card and three doubles in a row are now shown large to
  everyone. Not having enough money for a purchase is a small note beside the
  player, and tells you how much you are missing.
- Bots now sell everything they need for a debt at once, like you can.
- When a player goes bankrupt, the player they owe now gets only what is left,
  properties sold included: the bank no longer adds the rest. Rooms already open
  keep paying them in full.
- Selling properties to pay a debt has its own picture.

### Fixed

- With five players or more, the game log no longer covers anyone.
- Footsteps now follow the pawn on long moves, such as the World Tour.
- Pieces no longer stick out of their circle in the large announcements.

## [0.9.1] - 2026-12-24

### Added

- Buying out a city now rings the till, like any purchase, and building houses or a Hotel
  sounds like four quick blows of a hammer.
- Six new pieces to choose from: a hot-air balloon, a sailing ship, a steam train, a
  scooter, a globe and a pile of suitcases.

### Changed

- The plane of another player's World Tour now plays to its end, like your own.
- When the turn passes, the dice make a small jump and turn around themselves while they
  take the next player's colour, instead of changing it all at once.
- Every piece is now a real game piece, lacquered in your colour with gold trims. The
  car, the duck, the top hat, the cat, the dog and the dinosaur are sculpted again.
- The little faces are gone. A piece now shows its mood by moving: it hops when you win,
  leans when things go wrong and lies down during a pause.
- The home page shows the pieces larger, standing on the edge of the new game panel.
- The cap, the beanie, the wizard, the rocket, the robot and the boat are no
  longer available. In a game already under way, each is replaced by one of the new
  pieces, and nobody ends up with the same one as somebody else.
- A pawn alone on a space now stands in the middle of it instead of at its edge. When
  others join it, they make room for each other, up to eight, and close up again when one
  leaves. A pawn on its way goes round those who are waiting.
- The price of a World Tour now flies to the World Tour space, not to the bank on Start.

### Fixed

- The steps of a pawn all sound equally loud. Now and then, one of them was much louder
  than the others.
- The shadow of the dice touches them again: a bright line no longer runs between a die
  and its shadow.
- The list of cities opens again when you click it for the championship, a World Tour or a
  card. It leaves once the only possible city is chosen.
- The bar that shows how long a message stays no longer sticks out of the rounded corners
  of its button. The rays of the message go on into its point.
- The game now always opens over a secure connection, so nobody on the same Wi-Fi
  can read your session and play in your place. If your game was open at an address
  starting with `http://`, go back in with the room code.
- The pages of the game now run only the game's own code, and another site can no
  longer show the game inside its own page.

## [0.9.0] - 2026-12-24

### Added

- Up to eight players can now share a room, on the same board and at the same prices.
- A friend can join a match that has already started. They take over a bot, or a player
  who is gone, with that place's cash, cities, cards and turn, once the leader agrees.
- The game now has music and sounds: a tune before the match, five pieces during it, and
  short real sounds for the dice, the pawns, sales and rent. One button mutes everything,
  and music and sounds have separate volumes.
- A World Tour takes off with a cabin chime, then a plane passes right overhead.
- Choose what fills the middle of the board, on the home page or in the Video settings,
  even during a match. The garden comes first; 3D town, Classic, Map, Mat and Sky are the
  other choices, and each player keeps their own.
- Choose your pawn in the lobby: twelve figurines, including a dog, a cat, a rocket and a
  dinosaur. Two players never share the same one.
- In new rooms, stopping exactly on Start also lets you roll again. A tag beside the dice
  button always says why you play again.
- A new room rule plays without Hotels: cities stop at three houses.
- Slower computers can choose the new Potato PC graphics. The board stays in 3D and fully
  playable, with less scenery and fewer animations.
- A player counts as gone after a minute offline or without an answer. The game asks
  whether they are still there first, and one click keeps their place.
- When someone sells to pay a debt, or chooses a destination, a host city or a target,
  everyone sees which space they are looking at.
- A large painted picture tells everyone when a player goes bankrupt. Another one explains
  why three doubles in a row send you to the Island.
- The leader can remove a player from the lobby. The room then locks itself, so the leader
  decides who comes in next.
- These notes can now be read in French as well as in English, from the very first
  version on. They follow the language of the game.

### Changed

- The whole game has a new look: chunky buttons that sink when you press them, new
  lettering, redrawn icons, a new logo and a sunburst sky.
- The board looks drawn, in flat and cheerful colours, and it is larger. Pawns, houses,
  the stadium, the airport and the island are all new.
- Each city's Hotel is now a famous building of that city, and a bought beach gets a
  bungalow on stilts, both in their owner's colour. Saved rooms on the very first board
  keep their previous Hotel.
- Pawns now stand on the spaces themselves. Only the player in turn is solid and the others
  are see-through, so you can read every name and every price.
- Spaces go down a little under a walking pawn and come back up behind it, one after the
  other like the keys of a piano.
- The board of the home page is alive like in a match: the cup turns, the flags and the
  plane move, and in the 3D town so do the cars, the boat and the big wheel.
- A match opens faster, because the game prepares it while you are on the home page.
- During a match, players are round portraits in the corners of the board. The ring around
  a portrait is that player's turn clock, and what they pay or receive shows on it.
- Decisions rise from the bottom of the board like a hand of cards, with the price and the
  rent of each building level. During a forced sale, the price of each of your properties
  hangs on it.
- Your cards, your taxes and the purchases you cannot afford take the whole screen for a
  moment. Those of the others are told in a small note beside their portrait.
- The lobby shows eight clear places, with a card for each player and a room code you copy
  with one click. A new room starts with you alone, and you add bots where you want them.
- During a forced sale, you can choose several properties and sell them all at once.
- Once a forced sale has cleared the debt, the big button is "Keep playing", and a small one
  sells more if you choose another city.
- The end of a match shows the champion on a podium, with the final standings. One button
  folds the podium away: you see the finished board, with the winning spaces lit up.
- All Chance cards and special spaces have new painted pictures. Click a special space, such
  as Start, the Island or World Tour, to see the few figures that matter.
- The host city of the championship carries a golden cup with its rent multiplier, and the
  top of the screen always names it.
- Bots always build, like players: the "Bots can build" rule is gone.
- In new rooms, a Power Cut ends the next time the city's owner passes Start, instead of
  lasting three laps.
- A country owned by one player is now called a monopoly everywhere, and the card of each
  city says that it doubles the rent.
- Player colours are much easier to tell apart, and rents stand on their owner's colour.
- Cash beside the board is made of coins, notes, silver bars and gold bars. The piles grow
  and shrink as the money flies.
- The wheel that draws the first player shows everyone's portrait, gives each an equal
  share and closes by itself.
- When you turn the board, it settles on the nearest diagonal view, and the dice stay in
  front of you.
- The settings are easier to use: categories with icons on the left and one row for each
  setting. Streamer mode is now under Accessibility, with a shortcut on the home page.
- The time limit of a new match can now be one day at most, and unlimited matches stay
  possible. An unlimited match that everyone has left is kept for a week.
- The Polytour logo and the name of the studio, Rusutsu Studios®, are printed along the
  sides of the board.
- Rooms opened before this update get the new look, and keep their four places and their
  own rules. A friend can replace a bot or a missing player there too.

### Fixed

- Coming back to a room always works, even after several lost connections or reloads in a
  row.
- A pause during a roll keeps the roll: the dice and the pawn start again when you resume,
  and you still have all your time to choose.
- The dice no longer sink into the board while they tumble.
- Rules changed while the connection drops are sent once the room is back, instead of
  leaving the Start game button greyed out.
- When a room has expired, or its leader turns you away, the message leads back to the home
  page instead of offering a reconnection that cannot work.

## [0.8.0] - 2026-10-08

### Added

- Choose Easy, Medium or Hard bots before creating a room, then set each bot's
  level individually in the lobby. Their levels remain visible during the match.
  Easy bots sometimes pass up upgrades and buyouts; Hard bots plan more carefully.
  Every difficulty plays by the same rules and gets the same random dice.
- Play without a match time limit. Unlimited matches end through the enabled
  property wins or the last player standing; individual turns still have timers.
  You can also enter an exact match duration or a decision time from 10 to 60 seconds.
- Zoom the board with the wheel, +/- keys or a pinch, drag to rotate it, and
  Shift-drag to pan. Save your zoom, lock the view, or use Center map to return
  smoothly to the default view. Reduced motion resets the view immediately.
- Everyone sees an illustrated notice when a player cannot afford a free
  property or a buyout. It shows the player, property, price and available cash.
  Continue or Escape dismisses it before its four-second reading time ends.

### Changed

- Landing exactly on Start pays 150% of the salary: 600,000 with the default
  salary of 400,000. Crossing Start and stopping elsewhere pays the usual salary.
  Grand Tour receives the landing bonus too. Matches created before this update
  keep their original salary rule.
- A shared wheel reveals the randomly chosen starting player. Turns then follow
  the board clockwise, skipping empty seats and eliminated players. Existing
  matches keep their original turn order.
- Festivals are usually spread across different countries in new matches.
  Several festivals in one country remain possible, but are rare.
- Personal preferences and room rules share one Settings panel in the lobby
  and during a match. The leader can edit rules before starting; during play,
  everyone can read the rules without changing them.
- Language, graphics, board size, fullscreen, streamer mode and reduced motion
  are grouped in Settings. Personal choices are saved on this device and shared
  between its browser tabs. Audio remains coming soon.
- The board now visits Lyon, Marseille and Paris; Naples, Milan and Rome;
  Hamburg and Berlin; and Geneva and Zurich. The beaches are Seychelles,
  Maldives, Bora Bora and Hawaii. Prices, rents and tile positions are unchanged;
  older legacy boards keep their original destinations.
- Small houses are now cottages with owner-coloured roofs, chimneys, doors and
  windows visible from every side of the board.
- Rescue boat replaces the Jailbreak Chance card, with a boat and life-ring
  illustration. It releases everyone stranded on the Island without moving
  their pawns. Saved matches keep working with the renamed card.

### Fixed

- Bot difficulty explanations work on hover and keyboard focus, including when
  room rules are read only. Escape dismisses the explanation.
- Quick settings give labels and values clearer spacing. How to play has a book
  icon, and Center map and streamer mode explain their actions on hover or focus.
- Board gestures preserve property clicks and the Roll button. Trackpad pinches
  zoom the board without enlarging the whole page; intentional browser zoom
  shortcuts still work. A new gesture interrupts a view reset.
- Welcome, invitation and lobby board previews use their available desktop space.

## [0.7.5] - 2026-10-05

### Changed

- Maintenance release. Gameplay and room rules are unchanged.

## [0.7.4] - 2026-10-05

### Added

- Pause a solo match and resume with its remaining turn and match time intact.
  Multiplayer pauses require every human player's approval; a room can request
  one pause every five minutes.
- New Chance cards include Tailwind, Power Cut, Forced Sale, Shield, Patron and
  Roll Again. Fan Trip can send you to pay rent in the championship's host city;
  Gift makes you give a city to the poorest opponent.
- Keep an Escape card to leave the Island for free on a later turn. Held cards
  appear beside your cash and name; hover or focus a mini card to read it.
- Bare land flies a flag in its owner's colour as soon as it is bought.
- Streamer mode hides room codes and invitation codes while you share your screen.

### Changed

- New matches use a 36-card Chance deck with good and bad cards equally represented.
  Tax audit sends you to the Tax office, and Detour rolls for 1-6 spaces backwards.
  Existing matches keep the deck they started with.
- Each Chance card has its own drawing and a short explanation. Good cards have
  gold frames; bad cards have wooden frames. How to play holds the full details.
- Earthquake shakes the affected city, Power Cut darkens it, and Land Swap shows
  the new owners' colours. The game log identifies affected properties and players.
- Open the game log from its toolbar icon to see a compact history with action
  icons, coloured player names and clearly labelled doubles.
- First visits use your browser's French or English preference. A saved language
  choice takes priority.

### Fixed

- Your reduced-motion choice survives reloading, even when it differs from the
  operating system's preference.
- Held-card previews use the current illustrations, including the Escape card.
- Leaving or removing lobby players closes gaps between seats while preserving
  leadership, reconnection and players sharing one screen.
- Island choices explain unavailable actions and the remaining failed escape
  rolls before automatic release.
- The home screen, lobby and settings fit desktop displays more consistently.
  The welcome toolbar gives language, graphics and streamer mode matching controls.
- Missing pages offer a clear route home.

## [0.7.3] - 2026-10-04

### Changed

- Maintenance release. Gameplay and room rules are unchanged.

## [0.7.2] - 2026-10-04

### Changed

- Maintenance release. Gameplay and room rules are unchanged.

## [0.7.1] - 2026-10-04

### Changed

- The four-beach win is optional and off by default in new rooms. Existing
  matches keep their original win conditions.
- The leader's room settings save when the settings window closes.
- Start has a clearer arrow and is called Départ in French.

## [0.7.0] - 2026-10-04

### Added

- Build immediately after buying out a city: up to two houses before your first
  completed lap, three after it, or a Hotel on an eligible three-house city.

### Changed

- Owning all four beaches earns 200,000 rent. The property card shows the fourth
  rent tier. Existing matches retain their original rent and construction rules.

### Fixed

- After the dice reveal their total, your destination stays outlined in your
  colour throughout the move and the decision there.

## [0.6.1] - 2026-10-04

### Fixed

- Purchases, construction, sales, taxes and travel fees animate at the property
  or special space they belong to.
- Salary appears as soon as your pawn passes Start, including during World Tour,
  instead of waiting for the entire journey to finish.

## [0.6.0] - 2026-10-04

### Added

- Start has a small bank and a printed salary. Money animations make bank
  payments and property transactions easier to follow.

## [0.5.2] - 2026-10-04

### Added

- Choose whether three consecutive doubles send a player to the Island. The
  rule is on by default; turning it off lets the third double move normally.

## [0.5.1] - 2026-10-04

### Changed

- Festivals appear only on cities in new matches. Existing matches retain
  their original festival rules.

### Fixed

- Unavailable actions explain why on hover or keyboard focus, including missing
  cash, construction requirements and reconnecting.
- Chance cards and tax notices give everyone time to read before the next decision.
- Switch French and English directly with the globe-and-language button.
- Minimize a decision into a compact tab that keeps its countdown and selection.
- Joining and room preparation show progress inline.

## [0.5.0] - 2026-10-03

### Added

- Room settings summarize the active win conditions and explain how player-to-player
  gifts interact with bankruptcy and forced sales.

### Fixed

- Long settings scroll while their closing controls stay within short desktop screens.

## [0.4.4] - 2026-10-03

### Changed

- Refreshed French and English welcome text, creator credits and the project link.

## [0.4.3] - 2026-10-03

### Fixed

- The lobby board fills its preview area instead of appearing in a short canvas.

## [0.4.2] - 2026-10-03

### Fixed

- Leaving the lobby frees your seats and transfers leadership to another player,
  including in rooms with local players or people waiting for a place.

## [0.4.1] - 2026-10-03

### Changed

- Match graphics settings use clear High and Low choices in the pause menu.
- Room leaders choose a successor from player portraits.
- Property inspection uses fewer controls so the details stay easier to read.

## [0.4.0] - 2026-10-03

### Added

- Polytour has browser and home-screen icons, a share image, and French and
  English search descriptions. Private rooms stay out of search results.

## [0.3.1] - 2026-10-03

### Changed

- Festival cities display colourful pennant garlands, and the championship host
  keeps its searchlights.
- Two country groups have distinct concrete pavements to make them easier to tell apart.

## [0.3.0] - 2026-10-03

### Added

- Select the version in the welcome footer to read the game's release history.

### Changed

- The Championship corner has a stadium with a spinning trophy and lighting in
  the host's colour. World Tour has an airport, control tower and departing airliner.

## [0.2.0] - 2026-10-03

### Added

- Play opens a lobby with three bots. Friends joining with the room code can
  take a bot's place before the match starts.
- The room leader can lock the room, approve newcomers, transfer leadership,
  give a waiting player a bot's seat, and return everyone to the lobby.
- Several players can share one computer, with each decision labelled for the
  player whose turn it is. Mid-game newcomers can watch while waiting for a seat.
- Personal settings include graphics and reduced motion. Audio is marked coming soon.
- A High/Low graphics choice offers lighter rendering for older PCs.

### Changed

- World Tour can reach your own properties as well as unowned ones in new rooms.
  Existing matches retain their original destinations.
- Long moves follow the board route and show salary when passing Start. World
  Tour's destination picker includes the salary you will collect.
- Country groups have distinct colours and pavements. City lots separate their
  names and buildings from the price or rent strip; beaches have sandy ground.
- Player colours identify pawns, ownership and menus consistently. Softer road
  markings make names and prices easier to read.
- Animation catch-up and reconnect recovery run automatically.

### Fixed

- Invitation links ask only for a nickname, recover saved seats and offer retry
  or a return home when joining fails.
- Chance draws are independent of visible setup information and earlier draws.

## [0.1.0] - 2026-10-03

### Added

- First recorded playable desktop prototype: private rooms for 2-4 players,
  server bots, a 32-space 3D board, French and English controls, and reconnection
  to saved matches.
- Buy cities and beaches, build houses and Hotels, pay rent, and sell properties
  to settle debts. Inspect a property to see its owner, price and rent.
- Discover Chance cards, the Island, Championship and World Tour. Choose
  properties directly on the board for travel, hosting and forced sales.
- Play on a board grouped by country, with ownership colours, beach bungalows,
  a growing central town and turn countdowns beside each player.
- New matches use the reference economy and configured property wins. Matches
  already saved keep the rules and economy they started with.
