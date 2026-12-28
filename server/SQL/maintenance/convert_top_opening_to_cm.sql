# One-off: wings.top_opening used to be degrees each side; it is now the width of the top baby at its far end, in cm (2 - 4, or 0: a rectangle).
# The old degrees cannot be converted in SQL (the result depends on the knife's shape), so the openings are cleared: those wings are drawn as rectangles until set again.
# RUN ONCE, after reviewing it (and before the new version is used, or the new values would be cleared).
UPDATE wings SET top_opening = 0 WHERE top_opening > 0;
