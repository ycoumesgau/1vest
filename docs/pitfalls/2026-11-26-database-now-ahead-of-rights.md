# A row stamped by the database's `now()` can start after the rights' clock

Measured on 2026-11-26 with Postgres 16 and Node 22: a test grant inserted without `startsAt`
took the column's default, `now()`, with microseconds (`…06.787512`). The rights loaded right
after compare it with a JavaScript `Date` (`…06.787`), so the grant had not started yet and the
test failed about one run in three.

**Conduct:** a row whose time decides a right is stamped from the writer's clock (`w.now`), as
the services do; a test that inserts one sets the time itself.
