import * as Schema from "effect/Schema";

import { useLocalStorage } from "~/hooks/useLocalStorage";

const STORAGE_KEY = "t3code:home-charts-shown:v1";

/** Whether new-thread pages show usage charts, on this device. Settings, Appearance changes it. */
export function useHomeChartsShown() {
  return useLocalStorage(STORAGE_KEY, true, Schema.Boolean);
}
