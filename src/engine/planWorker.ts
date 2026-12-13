/// <reference lib="webworker" />
import { calculateMilkRunPlan } from './index';

/** Works out load plans off the page's main thread, so clicks and typing never wait for it. */
self.onmessage = (event: MessageEvent<{ id: number; args: Parameters<typeof calculateMilkRunPlan> }>) => {
  const { id, args } = event.data;
  try {
    self.postMessage({ id, plan: calculateMilkRunPlan(...args) });
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
};
