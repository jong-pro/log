-- Big hands per player per game (D-064): the best class for the recent-games badge and "Big hands only"
-- filter, and every baiman-or-better win as language-neutral keys (yaku keys from packages/shared/rules/yaku.json)
-- for the hover text. Filled from full logs only; null = no big hand, or no log.
alter table public.game_participants
  add column big_hand smallint check (big_hand between 1 and 3), -- 1 baiman, 2 sanbaiman, 3 yakuman (kazoe too)
  add column big_hands jsonb;                                    -- [{round, honba, by, points, han?, yakuman?, yaku?}]
