<!-- internal -->

### Fixed

- The browser test of a match whose code was lost on the way holds on Chrome 159, which asks
  for a failed file again at once: the file now stays out of reach until the page reopens.
