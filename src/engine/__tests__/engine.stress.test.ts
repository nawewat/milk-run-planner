import { describe, it } from 'vitest';
import { DEFAULT_TRUCK_SETTINGS, type PalletSettings } from '../../types/milkrun';
import { calculateMilkRunPlan } from '../index';
import { assertAllPlanInvariants } from './planInvariants';
import { randomScenario } from './randomScenario';

const SIX_WHEEL: PalletSettings = DEFAULT_TRUCK_SETTINGS;
const FOUR_WHEEL: PalletSettings = { ...DEFAULT_TRUCK_SETTINGS, vehicleType: '4w' };

describe('random order sets keep every loading rule', () => {
  for (const [name, settings] of [['6W', SIX_WHEEL], ['4W', FOUR_WHEEL]] as const) {
    it(`${name}: random order sets (STRESS_SEEDS, default 40)`, () => {
      for (let seed = 1; seed <= Number(process.env.STRESS_SEEDS ?? 40); seed++) {
        const { boxes, fgs, orders } = randomScenario(seed * 7919);
        try {
          assertAllPlanInvariants(calculateMilkRunPlan(orders, fgs, boxes, settings), orders);
        } catch (error) {
          console.log(name, seed * 7919, (error as Error).stack?.split('\n').filter((l) => l.includes('planInvariants')).slice(0, 2).join(' | '));
          throw error;
        }
      }
    }, 600_000);
  }
});
