<!-- internal -->

### Changed

- Split the browser suite into four CI groups instead of three, so a slow
  runner keeps a clear margin under the job time limit.

### Fixed

- Let the camera recentering check follow the move to its end on slow renderers
  instead of giving up after five seconds.
