/** Docs, use-remotion-environment and get-remotion-environment: these fields. */
export interface RemotionEnvironment {
  isStudio: boolean;
  isRendering: boolean;
  isPlayer: boolean;
  isReadOnlyStudio: boolean;
  isClientSideRendering: boolean;
}

/** We only render, and not in a browser. A new object each time, so that nobody can change it for the next one who asks. */
export const getRemotionEnvironment = (): RemotionEnvironment => ({ isStudio: false, isRendering: true, isPlayer: false, isReadOnlyStudio: false, isClientSideRendering: false });

const HERE = Object.freeze(getRemotionEnvironment());
/** The same object in every render, because a component may name it as a dependency. */
export const useRemotionEnvironment = (): RemotionEnvironment => HERE;
