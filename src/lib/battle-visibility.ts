/**
 * Battle tier (E to S) and battle power on screen, one switch each.
 *
 * Battles are on again (26 December 2026), so a card says its tier: "Tier B", or "Unrated" for an animal that
 * could not be identified. Battle power, the number behind the letter, stays off: no "Power 62", no battle-power
 * line or note. Set `SHOWS_BATTLE_POWER` to `true` to bring that back.
 *
 * Not behind these switches: rarity (Common to Mythic), the photo Grade, conservation status, and the
 * editorial tier lists at /tier-list and /rankings, whose S to E tiers come from a ranking's own order.
 */
export const SHOWS_BATTLE_TIER = true;
export const SHOWS_BATTLE_POWER = false;
