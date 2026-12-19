import { create } from "zustand";
import { persist } from "zustand/middleware";

export type VisualIntensity = "subtle" | "vivid";

interface VisualState {
  enabled: boolean;
  intensity: VisualIntensity;
  set: (patch: Partial<Pick<VisualState, "enabled" | "intensity">>) => void;
}

export const useVisualStore = create<VisualState>()(
  persist(
    (set) => ({
      enabled: true,
      intensity: "subtle",
      set: (patch) => set(patch),
    }),
    { name: "devhelper-visuals" },
  ),
);
