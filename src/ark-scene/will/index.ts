// The Will engine (Orders): an animal judges an open-ended order from chat by rules, not by a model.
// ~/AnimalDex-work/animal-commands/DESIGN.md §4 (lane will, 2026-12-18). Pure: no I/O, no Date, no Math.random.
//   judgeOrder(order, profile, state, trust, recent, day) → Decision        (judge.ts)
//   trust: newTrust, applyTrust, trustAfterClaim, trustAfterImpossibleClaim, trustDrift, trustBand, believes, lossScale, isSharp (trust.ts)
//   vocabulary: vocabularyOf, placesOf, canDo, nearestAct, ACTS              (vocab.ts)
//   places: biomeZone, fit, zoneFit, REGION_OF                                (habitat.ts)
//   one kind key for a named predator vs model slugs: kindKey, sameKind, namedKindNear (kinds.ts)
//   herd alarm numbers: herdVigilance, alarmCatchFactor, huntAbandonChance, huntAbandoned (herd.ts)
//   species rows (separate import): speciesRow, profileOf, speciesSlugs     (species.ts)
//   ports of Roblox rules: contest.ts, fightback.ts, endurance.ts; draws: hash.ts
export * from "./types";
export { dangerImpossible, eatsMe, judgeOrder, meets, relevantFoe, W as WILL_CONSTANTS } from "./judge";
export { headWord, kindKey, namedKindNear, sameKind } from "./kinds";
export {
  applyTrust,
  believes,
  isSharp,
  lossScale,
  newTrust,
  TRUST_DEFAULT,
  trustAfterClaim,
  trustAfterImpossibleClaim,
  trustAfterJudge,
  trustBand,
  trustDrift,
} from "./trust";
export { ACTS, canDo, canJump, canRoll, canRun, isBuiltin, nearestAct, placesOf, playLevel, vocabularyOf } from "./vocab";
export { biomeZone, fit, REGION_OF, zoneFit, ZONES } from "./habitat";
export { hashUnit, temperamentOf } from "./hash";
export { alarmCatchFactor, herdVigilance, huntAbandonChance, huntAbandoned } from "./herd";
// species rows: import from "./species" (speciesRow, profileOf); kept out of index.ts so the engine does not load the
// 0.86 MB species.json.
