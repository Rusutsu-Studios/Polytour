# Desktop rendering review - 3 October 2026

## Toaster (25 December 2026)

Under Potato PC, **Toaster** (« Grille-pain » in French) draws no 3D board at all: the
2D board of a browser without WebGL takes its place on the welcome page, in the room
and in the match. `BoardScene` is never mounted, and neither its code nor the code that
projects a space on the screen is fetched (`preload.ts`, `useBoardFocus.ts`), so the
page asks for no WebGL context. The pictures of the lots in the panels keep a part of
three.js: they are computed once from the building models and drawn as SVG. The board is
ordinary HTML, CSS and SVG: at rest it redraws nothing, and a walk only moves the pawn
that walks. The tier is saved like the others and changes at once, even during a walk;
going back to a 3D tier fetches the scene then. What it costs has not been measured on a
physical computer yet.

## Potato PC (6 October 2026)

Video settings offer Toaster, **Potato PC**, Low and High side by side, in that order.
The tier is opt-in and saved in the existing local settings record; existing
High/Low and legacy preferences retain their meaning. It applies to the welcome
preview, room lobby and match, and synchronizes across open tabs.

Potato PC uses DPR 0.75 and Low's disabled shadows and ambient animation. It
removes the central town, cash reserves, beach parasols and the three corner
models. Corner names, property levels and ownership, festival and championship
markers, shields, kept cards, dice, pawns and legal board
selection remain.
Switching preserves the Canvas, WebGL context, zoom and camera framing. Potato PC
goes without animations: it shows game events in still pictures,
without an animation frame between them. Game rules and the existing Director
handlers are unchanged.

At the same CSS size, DPR 0.75 draws 43.75% fewer pixels than Low's DPR 1. The
DOM HUD, decision dialogs and projected sale labels retain full resolution.
Printed board text softens; this is a manual tradeoff for weaker computers.
MSAA stays enabled so switching never recreates the graphics context during an
event. No automatic hardware detection, new dependency or renderer is added.

The diagnostic developed-board fixture at 1440 x 900 used forced Chromium
SwiftShader on 6 October 2026, requesting direct scene draws for four seconds
per sample, in Low, Potato PC, Low, Potato PC order on the same snapshot.
Low submitted 189 draw calls and 33,671 triangles; Potato PC submitted 112
calls and 12,707 triangles, about 41% fewer draw calls and 62% fewer triangles.
Active samples were 19.0-22.1 FPS in Low and 33.7-39.2 FPS in Potato PC. These
isolate rendering cost, not whole-turn responsiveness. Later changes to the
models change these counts. Exact FPS depends on host load and does not
establish performance on a physical low-end laptop, which is still to be
measured.

## Scope and baseline

The repository has no v1 tag. This review uses the first playable client,
`0ffd0e4476eb16d8ac74d494c3ecf5d98364eb77`, as v1 and compares it with
`f74b053c425126a509970e62ad4d064afa2d68f9` before the graphics-setting change.
All FPS and geometry figures below refer to those frozen revisions. The PR is
integrated with main at `8d8530f`, which also adds the town in the center;
its rendering performance has not been measured with the same comparison fixture.

The goal is practical support for older PCs and integrated graphics, with small
changes supported by measurements. No rules, protocol or server changes are needed.

## What changed since v1

- Both frozen versions render on demand and render no frames while settled idle.
  Repeated buildings are instanced, effects are bounded, and the scene is lazy loaded.
- The current scene uses a 2048 × 2048 shadow map, versus 1024 × 1024 in v1.
  That is four times as many shadow texels. Shadow mapping draws shadow casters in
  an additional pass; see the [Three.js shadow guide](https://threejs.org/manual/pages/shadows.html).
- Current tile geometry is simpler, and dice pips are instanced. In the developed
  board fixture, total submitted triangles fell from 48,602 to 24,237, while draw
  calls stayed almost unchanged at 237 versus 238, including shadows.
- The current game fills the desktop viewport. Tile textures have about 2.28 times
  v1's texel count, and lawn/road textures and cash reserves add detail. This makes
  fragment/shadow work a better first target than rewriting the geometry.

## Measured rendering fixture

Both frozen scenes were production bundled with the same installed dependencies,
at 1440 × 900 CSS pixels, four players and a developed board. Each variant starts
in a fresh Chromium page with its quality settings already applied. A GSAP camera
tween requests demand frames for six seconds. Native scene framing is retained and
checked in before/after screenshots.

Chromium 153 uses forced ANGLE SwiftShader software rendering on a Ryzen 7 7800X3D
with 63 GiB RAM. These are diagnostic samples, not measurements on an older PC or
integrated GPU. Browser scheduling and host workload affect absolute FPS. The
comparison isolates rendering; it is not a historical whole-app load benchmark.

| Scene and settings | Sampled active FPS |
| --- | ---: |
| v1, DPR 1, native 1024 shadows | 21.4 |
| Current, DPR 1, native 2048 shadows | 17.1 |
| Current, DPR 1, 1024 shadows | 20.2 |
| Current, DPR 1, shadows off | 27.1 |
| v1, DPR 1.5, native shadows | 11.9 |
| Current, DPR 1.5, native shadows | 9.7 |

The current renderer is slower in this software sample despite using fewer
triangles. Disabling its shadows removes 71 draw calls and 9,300 submitted
triangles. Reducing DPR from 1.5 to 1 removes 55.6% of drawing-buffer pixels;
native-DPR-1 PCs already get DPR 1, so shadow removal is the useful part for them.

An experimental DPR 0.75 with shadows off reached 30 FPS in this animation sample,
but visibly softened small city text. High and Low do not use it; Potato PC does.

Local evidence lives in `.local/performance/README.md`, `focused-results.json`,
`focused-*.png` and `.local/performance-review/`. Earlier experimental result files
are explicitly marked superseded: runtime DPR changes broke the harness camera
frustum, and direct shadow toggles missed material recompilation. No conclusion
uses those invalid samples. No animation-scheduler bug was established.

## Implemented change

The welcome gear opens the settings, with a **Video** page, before joining. During a match,
**Pause > Settings > Video** opens the same panel. It presents **Low** and **High**
beside Potato PC as explicit choices, with immediate effect and the same saved
local preference.
High is the default for a browser without a saved choice.
Low fixes DPR at 1 and disables live shadows.
It also keeps decorative town life and selection highlights still so the board
can idle between game events. High retains the existing rendering settings,
including the town's capped 30 FPS ambient loop added after the benchmark revision.
MSAA, materials, geometry and game-event choreography are preserved. There is no
hardware detector or new library.

Switching keeps the existing Canvas, WebGL context and Director animator. The
custom orthographic framing is reapplied when DPR changes because R3F's resize
otherwise overwrites the board's frustum. The preference never enters room rules
or the network protocol. The existing DOM board still handles WebGL failure.
The directional light's shadow flag also changes, updating shadow-dependent
material programs when switching modes on an existing Canvas.

## Local verification

- Typecheck, Biome, 182 unit/Worker tests, production build and bundle budgets pass.
- All 24 browser scenarios excluding optional live-beacon tests pass locally.
  The three production scenarios also pass against the actual built Worker/client,
  including a complete four-seat match and reconnect.
- The new browser regression runs with normal motion and verifies persistence,
  default High, bilingual button labels, keyboard switching and synchronized controls,
  DPR and live shadow-light settings, Low idle drawing versus High ambient
  drawing, unchanged Canvas/WebGL context and camera frustum, a real roll and reconnect.
- High and Low welcome/match rendering is checked at 1280 × 720, 1440 × 900
  and 1920 × 1080, with no page overflow or runtime errors. Reduced motion and a
  normal-motion roll are checked.

These are local checks. No deployment or target-hardware FPS claim is made.

Occasional SwiftShader captures showed dark lot or town building walls and roofs
in Low after switching quality. Other live bot-game captures and controlled
construction with the first buildings created in either High or Low rendered
correctly. Instrumented successful draws had matching CPU/GPU instance colors
and the expected lighting. The intermittent software-rendering issue remains
unexplained; no speculative renderer workaround was added.

## Baked models - 22 December 2026

The pawns, buildings, island, town rides and money piles are now baked into
vertex-coloured geometries. The same developed four-player board at 1440 x 900, DPR 1,
High graphics, with the shadow pass included, compared with `05dfdde`:

| | Before | After |
| --- | ---: | ---: |
| Draw calls | 294 | 172 |
| Submitted triangles | 56,738 | 82,904 |
| Median frame, SwiftShader | 92.3 ms | 95.4 ms |

Software rendering is about 5% slower: the median of 40 paired ratios is 1.047, with
half of them between 1.021 and 1.075. Both versions stayed open in one browser and
drew bursts of four frames in turn, each followed by a pixel readback. Fresh pages
measured one after the other varied by more than this difference, so they cannot
settle it. With the D3D11 GPU of the same desktop PC both versions took about 2-3 ms,
too short to rank them. No older or integrated GPU was measured.

## See-through pawns - 23 December 2026

A waiting pawn takes four draws instead of one: its solid base, the depth of its
figure, its pale rim and its colours. Potato PC leaves the rim out. Only the base
casts a shadow, so on High each waiting pawn adds three draw calls to the two of a
solid one: nine with four players, 21 with eight. The rim's shape is a copy of the
figure with shared corners, made once per pawn. The inner road and its 1024 x 1024
texture are gone. These are counts, not measured frame times: no comparison was
timed for this change.

## Drawn look - 23 December 2026

Toys are shaded in three flat steps (`meshToonMaterial`), under one ambient light and
one sun instead of three lights. An ink line around the pawn in turn, the buildings on
the lots and the corner models adds one draw per kind of model, one for all the city
Hotels and none for shadows. Same boards at 1440 x 900, DPR 1, compared with `e6ea9c2`,
shadow pass included:

| | Before | After |
| --- | ---: | ---: |
| High, four players, every building level | 170 calls, 94,230 triangles | 180 calls, 104,838 triangles |
| High, eight players, a Hotel in every city | 159 calls, 126,314 triangles | 167 calls, 143,163 triangles |
| Low, four players, every building level | 120 calls, 58,758 triangles | 130 calls, 69,366 triangles |
| Potato PC, four players, every building level | 69 calls, 23,702 triangles | 69 calls, 23,702 triangles |

Potato PC leaves the lines out. On High, three runs of each version in turn, each on a
fresh page with 40 frames read back, gave a median SwiftShader frame of 83.6-97.1 ms
before and 79.9-90.0 ms after with four players, and 80.7-97.4 ms before and
83.9-92.7 ms after with eight. One version varies by more than the two differ, so this
shows no large cost and ranks neither.

A pawn's line takes 1 to 10 ms to build on the test PC, so each pawn keeps the shapes
of both its looks. With eight players on High, a production build and the processor
slowed four times, the longest frame while the turn passes had a median of 71-76 ms
in three runs of 12 turns, against 115-131 ms when every turn built the two pawns
again. This ran on the physical GPU of one PC. In SwiftShader, drawing takes most of
the frame and the two overlap: 99-122 ms against 110-117 ms.

The line was removed again on the same day, and the draws it added with it. The flat
shades and the two lights stay.

## Lacquered pieces - 24 December 2026

The twelve sculpted pieces replace the figurines: about 2,600 triangles each, one mesh, and
a small shader that reads its gloss from one 512 x 128 picture. A board with eight
players at 1440 x 900, DPR 1, High graphics, shadow pass included, compared with
`6fcaca3`:

| | Before | After |
| --- | ---: | ---: |
| Draw calls | 114 | 114 |
| Submitted triangles | 93,300 | 111,280 |
| Median frame, SwiftShader | 93.7 ms | 95.8 ms |
| Median frame, D3D11 GPU | 1.98 ms | 2.02 ms |

Both versions stayed open in one browser and drew bursts of four frames in turn, each
followed by a pixel readback. The median of 40 paired ratios in software is 1.007, with
half of them between 0.958 and 1.038; on the GPU, 200 pairs give 1.026, half of them
between 0.904 and 1.138. This shows no large cost and ranks neither. One desktop PC was
measured, no older or integrated GPU.

The board fetches 361 kB of meshes and 63 kB of reflections with the 3D scene, never with
the page itself. A portrait takes about 20 kB, and a page asks only for those it shows.

## Opening a match - 24 December 2026

The home page, the lobby and the match each make their own WebGL context, so each one
builds its shaders again. The first frame used to wait for some forty of them in turn.
`gl.compile` now asks for all of them before that frame, and the driver builds them
side by side.

Once the first board is drawn, `client/preload.ts` fetches the rest of a match one item
at a time, when the browser is idle: its code, the building pictures, the sound code
unless muted, then every card, item and notice picture. It opens no audio context and
fetches no sound file. An iPhone has a little more sound code, 3 kB, that no other device
loads. A browser with `saveData` gets nothing ahead, and a phone
without a board only the sound code. The match code used to load with the page itself,
beside the board; it now waits for the board, or for the player to join a room.

Two production builds measured in turn on one PC (RTX 3080 Ti, headless Chromium, 1440 x
900, cold cache, 3D town in both, 4 seconds on the home page), before and after, three
runs each, in milliseconds:

| | Before | After |
| --- | ---: | ---: |
| Home board drawn, local server | 2054, 2104, 1856 | 1629, 1559, 1470 |
| Home board drawn, 10 Mbit/s and 40 ms | 3582, 3655, 3573 | 3021, 2964, 2926 |
| Start button to the match board, local server | 591, 606, 546 | 525, 505, 484 |
| Start button to the match board, 10 Mbit/s and 40 ms | 585, 580, 603 | 478, 490, 499 |
| Start button to the first moment, local server | 646, 659, 590 | 559, 541, 524 |
| Start button to the first moment, 10 Mbit/s and 40 ms | 636, 629, 658 | 521, 524, 540 |

The first paint of the page does not change beyond the spread of the runs. The home page
downloads 2.3 MB before its board instead of 2.5 MB, then 2.4 MB of match files behind
it. At 10 Mbit/s that queue is not finished after 4 seconds; what is missing then loads
when it is shown, as before. A slower or integrated GPU was not measured.

Keeping one scene alive from the home page to the match would remove the rest of that
wait. It needs one board above the three pages, with its view reset between them, and
has not been tried.

## Living home and lobby boards - 24 December 2026

The boards of the home page, the lobby and an invitation now draw 30 frames a second
like a match, where they used to draw none at rest. Processor use over 12 seconds of
the home page at 1440 x 900, as a share of one core, on a PC with an RTX 3080 Ti and 16
threads: 4 to 6% for the graphics process and as much for the page, against 2% and 1%
for the still board. In software rendering the graphics process went from 2% to over
six cores, more when the PC was otherwise idle. `useAmbientLife` therefore rests as
long as a frame took once frames take over 40 ms, which about halved that cost: 607%
against 1076% at 1440 x 900, and 525% against 1044% at 2560 x 1440. A physical
integrated GPU was not measured; Low graphics and Potato PC keep every board still.

## Painted buildings - 24 December 2026

Every building of the lots is now a sculpted mesh with soft shadows and gloss, in one
batch. One draw call shows them all and one more draws their shadows, so a board counts
116 draw calls whatever stands on it, against 120 to 122 before. It draws more triangles,
shadows included: 302,000 with a Hotel in all twenty cities (142,000 before) and 254,000
with three houses in each (133,000 before).

Time to draw one frame with its shadows at 1440 x 900, both versions in turn in one
browser on one PC (RTX 3080 Ti), median in milliseconds:

| | Before | After |
| --- | ---: | ---: |
| Graphics card, three houses in every city, High | 1.8 | 1.9 |
| Software rendering, a Hotel in every city, High | 95 | 119 |
| Software rendering, a Hotel in every city, Low | 68 | 95 |
| Software rendering, a Hotel in every city, Potato PC | 31 | 53 |
| Software rendering, half the cities bought, High | 102 | 114 |
| Software rendering, half the cities bought, Potato PC | 25 | 29 |

The difference is in the triangles themselves: the shadows of the buildings take 8 ms of
the 119. Lighter shapes for the shadows alone were tried and left out, because they looked
lumpy for that little. An older or integrated GPU was not measured.

`buildings.bin` weighs 531 kB, fetched with the 3D scene and kept by the browser. The home
page downloads 3.25 MB before its board instead of 2.78 MB. Its board shows after the same
1.0 s from a local server, and after 3.4 s instead of 3.0 s at 10 Mbit/s and 40 ms, on a
first visit.

## Coming back to the game - 25 December 2026

Every file of the build has a hash of its content in its name, and a browser now keeps
these for a year (`public/_headers`). Before, it asked for each of them again on every
visit, to be told that nothing had changed. The portraits and the sounds of `public/`
keep their name when they change, so they are still asked for.

React, Motion and Zod have a file of their own, and so do three.js with its renderer,
react-three-fiber and gsap (`vite.config.ts`). They used to share files with the game's
code, whose names change with every version. The core of three.js stays apart from the
renderer: it is all that Toaster needs for the pictures of the lots.

The two Latin fonts are asked for by the page itself, beside the code, instead of by the
first text drawn with them.

| | Before | After |
| --- | ---: | ---: |
| Requests from the home page to a match, second visit | 110 | 27 |
| JavaScript fetched again after a one-line change, gzip | 519 kB | 204 kB |
| Same, on the home page before its board, over HTTP/2 with Brotli | 443 kB | 128 kB |
| JavaScript of the first page, gzip | 240.2 kB | 244.2 kB |
| JavaScript of the home page and the match on Toaster, Brotli | 449 kB | 449 kB |

The requests were counted in Chromium against the production build and the local asset
server of Cloudflare, with a profile that keeps its files between visits. No frame rate
changes.

The fonts were timed on first visits at 20 Mbit/s and 40 ms, from an HTTP/2 server that
sends the files by the browser's priorities. Medians of 14 visits of each version in turn:

| | Before | After | Asked for in the head |
| --- | ---: | ---: | ---: |
| First paint, the welcome text before any script | 188 ms | 182 ms | 310 ms |
| Form drawn | 400 ms | 390 ms | 409 ms |
| Both fonts there | 515 ms | 256 ms | 260 ms |

They are asked for at the end of the body because Chromium holds the first paint for a
font asked for in the head. The times of the form differ by less than the runs do.

`pnpm check:bundle` refuses a build where a file without a hash would be kept, where
anything Toaster can fetch leads to the renderer, react-three-fiber or gsap, or where the
fonts asked for ahead are not the Latin ones of the styles, or hold the first paint.

## Less work for the interface - 25 December 2026

What the page does beside the 3D board: draw the panels, write the texts, prepare the
pictures of the cards. The measures below come from a virtual machine without a graphics
card, shared with other work: the drawings of the match vary by a few from run to run, and
the times only compare two versions opened in turn on the same machine. The effect on the
frame rate of a physical computer was not measured.

| | Before | After |
| --- | ---: | ---: |
| Drawings of the match over 20 decisions of the bots (104 events) | 124 | 64 |
| - replaced by the next one before anybody could see them | 60 | 3 |
| Number formatters made over 12 decisions, 250 events in the log | 9,419 | 4 |
| Time in `MatchView` alone over those 12 decisions | 345 ms | 6 ms |
| Page held when a turn passes, median, Low graphics | 76 ms | 21 ms |
| Preferences saved for 24 turns of the wheel | 24 | 1 |
| Processor time to draw a building of a card, median of 256 | 169 ms | 70 ms |

- **Silent events.** The Director waited for events that play nothing, and each wait let
  React draw the whole match. It no longer does (ANIMATION.md, Director).
- **Game log.** Every drawing of the match wrote the whole log again, closed or not. It is
  written while it is open, and only its last forty lines.
- **Amounts.** Each amount on screen made a number formatter to use it once. The few that
  the game needs are kept.
- **Pictures of the buildings.** They are drawn by the processor when a card first shows
  them. The pixels are the same, byte for byte, for every building in every colour.
- **Zoom.** The board follows the wheel in the same number of frames as before; the
  preference is saved when the wheel stops.

A frame of the board costs what it did: draw calls, triangles and uploads are equal at
rest, during a roll, a walk and the end of a turn, and so are its pixels. What goes away
is work between the frames.

Drawing ahead the pictures that all cards share (plants, sign, shadows) was tried on the
home page and left out. Each of the 18 held the page for 15 to 45 ms at best on that
machine, about the time between two frames of a living board (33 ms): the frames of the
home page came every 250 to 400 ms while they were drawn, against 133 ms.

## The ground and the shadows of the board - 25 December 2026

Four changes of what the graphics card and three.js do for a picture that stays the same:

- **No shadow layers without shadows.** Low and Potato PC painted the clear plane that
  receives the shadows, 200 units wide, for nothing.
- **A material for each kind of shadow** (`scene/shadow-depth.ts`). With its single
  material, three.js looked the same programs up again in every picture.
- **One pass for the light beams and the dice trails**, where their two sides were painted
  one after the other. The shaders of the beams are also built with the others when the
  match opens: 2 programs were linked in the middle of play when the first championship
  started, and none are now.
- **The base of the board painted last on a computer**, once the lots and the lawn have
  hidden it (`basePaint` in `scene/layers.ts`). Televisions, phones and tablets keep it
  first.

What the card computes for one picture at rest, in screens: 1 is every pixel once. Counted
with shaders that add one to each pixel they paint, so the machine does not matter.

| Board | Ground, before | Ground, after | Shadow layers, before | after | All, before | All, after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 4 players, garden, High, 1440 x 900 | 0.558 | 0.236 | 0.624 | 0.624 | 1.580 | 1.257 |
| 4 players, garden, High, 1920 x 1080 | 0.507 | 0.213 | 0.658 | 0.658 | 1.525 | 1.231 |
| 8 players, 3D city, High, 1440 x 900 | 0.558 | 0.236 | 0.599 | 0.599 | 1.742 | 1.420 |
| 4 players, garden, Low, 1440 x 900 | 0.558 | 0.236 | 0.624 | 0 | 1.578 | 0.634 |
| 4 players, garden, Low, 1920 x 1080 | 0.507 | 0.213 | 0.658 | 0 | 1.523 | 0.574 |
| 4 players, map, Low, 1440 x 900 | 0.424 | 0.102 | 0.748 | 0 | 1.697 | 0.630 |
| 4 players, garden, Potato PC, 1920 x 1080 | 0.508 | 0.215 | 0.682 | 0 | 1.439 | 0.465 |

Times three.js looks a program up again in one picture:

| Board | At rest | During a roll | During a walk |
| --- | ---: | ---: | ---: |
| 4 players, garden, High, before | 12 | 14.8 | 12 |
| 4 players, garden, High, after | 0 | 0 | 0 |
| 8 players, 3D city, High, before | 18 | 20.8 | 18 |
| 8 players, 3D city, High, after | 2 | 2 | 2 |
| 4 players, garden, Low, before | 0 | 3 | 0 |
| 4 players, garden, Low, after | 0 | 0 | 0 |

The last two of the 3D city are the jets of its fountain: painted in one pass, they change
by up to 52 levels out of 255. Draw calls go from 118 to 117 at rest on High with 4 players
and from 177 to 176 with 8 in the 3D city.

The pictures of a match were compared pixel for pixel in software rendering: at rest, in
a roll, in a walk, with a choice and a sale open, and with the board turned and tilted.
The beams of the stadium change by 1 or 2 levels out of 255, on up to 172 pixels at 1440
x 900 and 244 at 1920 x 1080, and 813 with the board as close as it comes. Everything
else is the same. For that, a base painted last only shows where it is strictly nearer:
on the seam with its rim both are at the same depth, and one or two pixels of the edge
changed by up to 20 levels with the usual comparison.

No physical graphics card was measured, so this says nothing about frames per second. The
number of pictures drawn is the same too: this makes each one cheaper.

## Animations at every refresh - 25 December 2026

The dice, the pawns and the money moved on one refresh of the screen in two: GSAP ran
before React Three Fiber in a refresh, and the picture it asked for came at the next one.
`scene/use-redraw.ts` asks for the next picture while one is being drawn. Pictures drawn
per second of a 60 Hz screen, counted with a clock moved by hand, so on a computer that
always keeps up:

| | At rest | During a roll | During a walk | Next player |
| --- | ---: | ---: | ---: | ---: |
| High, before | 30.5 | 31 | 30.8 | 32 |
| High, after | 30.5 | 60 | 60 | 60 |
| Low, before | 0 | 31 | 30 | 30 |
| Low, after | 0 | 60 | 60 | 60 |
| Television, High, before and after | 30.5 | 31 | 30.8 | 32 |

4 and 8 players give the same numbers. A computer has twice the pictures to draw while
something moves; one that cannot follow draws between 30 and 60, less evenly than before.
No physical graphics card was measured. A television keeps its rate until one is: the
choice is `drawsEveryRefresh` in that file. `e2e/board-pace.spec.ts` counts both, and that
the board rests again.

## Further work worth considering

Test High and Low on a physical older integrated-GPU PC with an ordinary roll
and a developed board. Record frame times and hardware/browser versions. A smaller
standard shadow map is a possible later compromise, but its default visual quality
has not been changed. Texture atlases, automatic quality tiers and a new renderer
are not justified by this review.
