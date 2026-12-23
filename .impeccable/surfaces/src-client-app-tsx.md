---
version: 1
slug: "src-client-app-tsx"
primary_target: "src/client/App.tsx"
related_targets: ["src/client/App.css","src/client/styles/tokens.css","src/client/ui/MatchView.tsx","src/client/scene/BoardScene.tsx"]
---

# PC match surface

## Scope and mode

App.tsx, which only composes the home, lobby and match views, their stylesheets in
`src/client/ui`, and the shared ones in `src/client/styles`. Experience: the board is
the play surface. The visual system is in DESIGN.md.

## Audience, task and constraints

Four friends on PC, or one human with three server bots. Roll, buy, build and finish
a match using mouse and keyboard. Preserve authoritative rules, credentials,
reconnect, the Director, illustrated decisions and hidden detail tools.

## Chosen direction

"Atlas": a calm map application whose map is the board. White surfaces, hairlines,
water with depth contours, one family of type, and the player's own colour as the only
accent. The board keeps the shape the user pinned: thin physical edge, shallow lots,
small buildings, readable printed names and amounts, pawns on an inner road.

During a match the players share one line at the top, the tools sit in a rail on the left
and the roll button is alone under the board. A decision about a space opens as a
sheet on the side opposite that space while the board makes room; answers given on the
board itself keep to a small sheet in a bottom corner.

## Memorable moment

The dice settle to server values, the pawn walks the visible route, a city opens with
its picture, its building levels and its prices, and only confirmation changes the game:
the houses then land on their lot in that same picture.
Moments are one large picture and one sentence: a compass picks the first player, a
card shows the pawn in its scene, and the results put every pawn on a podium.

## Welcome and languages

The home page is a white panel beside the live board: a name, three native sliders for
starting cash, salary and festivals, the bot level, one play button, and the room code
under it. The lobby widens the same panel with the seats and the rules, and the same
board slides aside for it. Full settings
retain precise number inputs, rule toggles and discrete duration/decision sliders. No
promotional slogans or decorative captions. French/English switching is a local display
preference; it updates board labels, cards, decisions and tools without reconnecting.

## Match menu

The rail's pause icon opens Continue, Settings and Leave. Solo play pauses
immediately and resumes on closing. Multiplayer requires every human's consent,
including local players, with a 30-second vote and one request per room every five
minutes. Any human can resume an agreed pause; dismissing the menu keeps multiplayer
paused and its visible status reopens the menu. Leaving asks once more. Personal settings
share one panel between the header and the pause menu: one fixed-size window with the
categories and the language on the left, and one row per setting on the right.
Video holds Potato PC/Low/High graphics, a persisted 80-200 % board zoom slider,
a board view lock, Default view and fullscreen; Accessibility offers streamer
mode and System/On/Off reduced motion; Audio holds the mute switch, two volumes and the
credits. The welcome screen keeps a streamer shortcut. A versioned browser preference
store preserves legacy choices and synchronizes open tabs. Debug is last and appears only
in development or with ?debug.

Board inspection opens only from a clicked space, without step arrows. The room sheet
presents player portraits with names; the leader chooses an eligible successor there.
In debug mode the match measures the HTTP round trip to a static Cloudflare asset every
five seconds while it is connected and the page is visible and online. Debug shares this
stream, with the contacted host and Cloudflare entry point (code, location and region).
A tiny bottom-right `AMS · 42 ms` readout keeps refreshing outside Debug, without a
background or extra controls. The expanded Debug page draws connected players' ingress
routes toward one shared GameRoom with local SQLite and plots real room WebSocket round
trips; those pings run only while the page is visible. Diagrams do not infer the object's
location from an ingress POP or show SQLite as a remote network hop.

New decisions and cards keep progressing without replacing the menu's focus. The sliders
icon separately displays the fixed room rules, and the people icon displays the room
code. Playback has normal pacing and automatic recovery; there are no manual speed or
finish-animation controls.

## Verification and unresolved work

Check 1280x720, 1440x900, 1920x1080, 2560x1440 and 3840x2160 with both a real local match
and authored developed-board fixtures; 390 px and a 420 px high window must stay usable.
Record dated evidence and revision in PLAYABLE_CHECKPOINT.md; one connection does not
establish distributed human gameplay or production. Balance remains provisional and
target-PC FPS unmeasured.
