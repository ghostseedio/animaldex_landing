# Ark decisions logged on landing branch `pc-hosting`

The Ark's decision log is `docs/ark/DECISIONS.md` in the app repo (rows to 553 on its main). Landing has no copy, so this
lane's rows are kept here for 0d to carry over, like `DECISIONS-pc-live-server.md` and `DECISIONS-pc-live-terrain.md`.
Rows start at 561, clear of 554–560 (555 and 557 are each used more than once across lanes).

| # | Date | Decision |
|---|------|----------|
| 561 | 2026-12-01 | **The kept pose has its facing: ark-control's beats carry `yaw` as PC-RESTS-READ's M2 reads it.** M2 (app `pc-rests-read` b31d36e95) re-creates M1's `ark_live_heartbeat_v1` with one line: each beat's `yaw` key (radians, a JSON number with \|yaw\| ≤ 1000) becomes `voyage_control_locks.pose_yaw`, wrapped to [-π, π], and the lock's delete copies it into `voyage_player_rests.yaw`. The room already sent `yaw` (PC-LIVE-SERVER), but as the client sent it: the validator keeps a client's yaw unwrapped, so a long spin or a hostile client past ±1000 rad would have stored a NULL facing. `beatOf` now sends `wrapAngle(yaw)` ([0, 2π), 3 decimals); a non-finite yaw goes as JSON null, which M2 keeps as NULL. No parameter or wire change: the heartbeat stays `ark_live_heartbeat_v1($1::jsonb)`. Evidence: a room test (asked 1.234 / -1 / 5000 → sent 1.234 / 5.283 / 4.868; the unwrapped mutant fails it); store-pg's live test over a throwaway Postgres with M1 + M2 + hygiene (the acts harness's own world) checks the lock's `pose_yaw` after a beat, the rest row's x, z and yaw after the player's release (the closing beat before the end), no user or session in it, and `voyage_player_rests_v1` giving the yaw back; a no-yaw mutant fails it. That test also read a `slug` column `voyage_animals` never had; it now uses M1's own `voyage_model_slug`. |
