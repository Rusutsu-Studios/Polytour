<!-- bump: minor -->

### Added

- The leader can remove a player from the lobby, after a confirmation. The place opens
  up, the players sharing that screen leave too, and the room locks itself so the leader
  decides who comes in next.

### Changed

- When your turn runs out without a click, the game asks right away whether you are still
  there. In rooms with short turns, a place can only be given to someone else after a full
  minute without a sign from its player.
- A turn that ran out while you were disconnected no longer counts against you when you
  come back.
- The time limit of a new match goes up to one day, or stays unlimited. Rooms already set
  to a longer match keep it.
- An unlimited match that everyone has left is kept for a week, then removed.
- Player names keep every alphabet and emoji. Invisible characters that could hide or
  scramble a name are no longer accepted.
- When the waiting list is full, someone who never opened the room gives up their spot to
  the next arrival.

### Fixed

- When the leader turns you away or removes you, even while you are offline, or when the
  room expires while you are connected, the message leads back to the home screen instead
  of offering to reconnect, which could never work.
- When the game restarts for an update, a player who does not come back within a minute
  counts as gone, as after any other disconnection: a friend can take over their place,
  and the lead passes on if they had it.
- Rooms stay smooth when someone repeats the same change many times in a row: after a long
  series the game asks to wait a few seconds.
- On the results screen, the leader can no longer hand the room to someone who is offline,
  which left nobody able to open the next lobby.
