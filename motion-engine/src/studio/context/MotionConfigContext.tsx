import React, { createContext, useContext } from "react";
import { z } from "zod";
import { STUDIO_ACCENT_THEMES, StudioAccentThemeKey } from "../tokens";

export const motionCompositionSchema = z.object({
  cameraIntensity: z.number().min(0).max(2).default(1),
  enableMotionBlur: z.boolean().default(true),
  enableAudio: z.boolean().default(true),
  masterVolume: z.number().min(0).max(1.5).default(0.75),
  accentTheme: z.enum(["default", "cyber-cyan", "gold-noir"]).default("default"),
});

export type MotionCompositionProps = z.infer<typeof motionCompositionSchema>;

export const DEFAULT_MOTION_CONFIG: MotionCompositionProps = {
  cameraIntensity: 1,
  enableMotionBlur: true,
  enableAudio: true,
  masterVolume: 0.75,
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

export const MotionConfigProvider: React.FC<MotionConfigProviderProps> = ({
  cameraIntensity = DEFAULT_MOTION_CONFIG.cameraIntensity,
  enableMotionBlur = DEFAULT_MOTION_CONFIG.enableMotionBlur,
  enableAudio = DEFAULT_MOTION_CONFIG.enableAudio,
  masterVolume = DEFAULT_MOTION_CONFIG.masterVolume,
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
        masterVolume,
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
