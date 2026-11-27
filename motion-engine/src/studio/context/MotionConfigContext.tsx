import React, { createContext, useContext } from "react";
import { z } from "zod";
import { STUDIO_ACCENT_THEMES, StudioAccentThemeKey } from "../tokens";

export const motionCompositionSchema = z.object({
  cameraIntensity: z.number().min(0).max(2).default(1),
  enableMotionBlur: z.boolean().default(true),
  enableAudio: z.boolean().default(true),
  accentTheme: z.enum(["default", "cyber-cyan", "gold-noir"]).default("default"),
});

export type MotionCompositionProps = z.infer<typeof motionCompositionSchema>;

export const DEFAULT_MOTION_CONFIG: MotionCompositionProps = {
  cameraIntensity: 1,
  enableMotionBlur: true,
  enableAudio: true,
  accentTheme: "default",
};

interface MotionConfigContextValue extends MotionCompositionProps {
  themePalette: (typeof STUDIO_ACCENT_THEMES)[StudioAccentThemeKey];
}

const MotionConfigContext = createContext<MotionConfigContextValue>({
  ...DEFAULT_MOTION_CONFIG,
  themePalette: STUDIO_ACCENT_THEMES.default,
});

interface MotionConfigProviderProps extends Partial<MotionCompositionProps> {
  children: React.ReactNode;
}

/**
 * Exposes live Remotion Studio schema parameters (camera intensity, motion blur,
 * audio toggle, accent theme) to all scenes, camera rigs, surfaces, and transitions.
 */
export const MotionConfigProvider: React.FC<MotionConfigProviderProps> = ({
  cameraIntensity = DEFAULT_MOTION_CONFIG.cameraIntensity,
  enableMotionBlur = DEFAULT_MOTION_CONFIG.enableMotionBlur,
  enableAudio = DEFAULT_MOTION_CONFIG.enableAudio,
  accentTheme = DEFAULT_MOTION_CONFIG.accentTheme,
  children,
}) => {
  const themePalette =
    STUDIO_ACCENT_THEMES[accentTheme] ?? STUDIO_ACCENT_THEMES.default;

  return (
    <MotionConfigContext.Provider
      value={{
        cameraIntensity,
        enableMotionBlur,
        enableAudio,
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
