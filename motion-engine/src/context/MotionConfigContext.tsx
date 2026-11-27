import React, { createContext, useContext } from "react";
import { z } from "zod";
import { ACCENT_THEMES, AccentThemeKey } from "../constants";

export const motionCompositionSchema = z.object({
  cameraIntensity: z.number().min(0).max(2).default(1),
  enableMotionBlur: z.boolean().default(true),
  accentTheme: z.enum(["default", "cyber-cyan", "gold-noir"]).default("default"),
});

export type MotionCompositionProps = z.infer<typeof motionCompositionSchema>;

export const DEFAULT_MOTION_CONFIG: MotionCompositionProps = {
  cameraIntensity: 1,
  enableMotionBlur: true,
  accentTheme: "default",
};

interface MotionConfigContextValue extends MotionCompositionProps {
  themePalette: (typeof ACCENT_THEMES)[AccentThemeKey];
}

const MotionConfigContext = createContext<MotionConfigContextValue>({
  ...DEFAULT_MOTION_CONFIG,
  themePalette: ACCENT_THEMES.default,
});

interface MotionConfigProviderProps extends Partial<MotionCompositionProps> {
  children: React.ReactNode;
}

/**
 * Exposes live Remotion Studio schema parameters (camera intensity, motion blur,
 * accent theme) to all scenes, camera rigs, and transitions.
 */
export const MotionConfigProvider: React.FC<MotionConfigProviderProps> = ({
  cameraIntensity = DEFAULT_MOTION_CONFIG.cameraIntensity,
  enableMotionBlur = DEFAULT_MOTION_CONFIG.enableMotionBlur,
  accentTheme = DEFAULT_MOTION_CONFIG.accentTheme,
  children,
}) => {
  const themePalette = ACCENT_THEMES[accentTheme] ?? ACCENT_THEMES.default;

  return (
    <MotionConfigContext.Provider
      value={{
        cameraIntensity,
        enableMotionBlur,
        accentTheme,
        themePalette,
      }}
    >
      {children}
    </MotionConfigContext.Provider>
  );
};

export const useMotionConfig = (): MotionConfigContextValue => {
  return useContext(MotionConfigContext);
};
