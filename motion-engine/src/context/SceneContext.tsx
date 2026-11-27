import React, { createContext, useContext } from "react";
import { useVideoConfig } from "remotion";

export interface SceneContextValue {
  sceneId: string;
  sceneIndex: number;
  sceneDuration: number;
}

const SceneContext = createContext<SceneContextValue | null>(null);

interface SceneProviderProps extends SceneContextValue {
  children: React.ReactNode;
}

/**
 * Provides sequence-accurate scene metadata (duration, id, index) so child
 * components and VirtualCamera do not mistakenly read root composition duration.
 */
export const SceneProvider: React.FC<SceneProviderProps> = ({
  sceneId,
  sceneIndex,
  sceneDuration,
  children,
}) => {
  return (
    <SceneContext.Provider value={{ sceneId, sceneIndex, sceneDuration }}>
      {children}
    </SceneContext.Provider>
  );
};

/**
 * Reads the enclosing SceneContext, falling back gracefully to root video config
 * when rendered standalone in isolation tests.
 */
export const useSceneContext = (): SceneContextValue => {
  const ctx = useContext(SceneContext);
  const { durationInFrames } = useVideoConfig();

  if (ctx) {
    return ctx;
  }

  return {
    sceneId: "standalone",
    sceneIndex: 0,
    sceneDuration: durationInFrames,
  };
};
