import { type ComponentType, createContext, type ReactNode, useContext } from "react";
import { renderToTree } from "./renderer.ts";

const Frame = createContext(0);
export const useCurrentFrame = () => useContext(Frame);
export const AbsoluteFill = ({ children }: { children?: ReactNode }) => <div style={{ position: "absolute" }}>{children}</div>;
export const staticFile = (name: string) => `/public/${name.split("/").map(encodeURIComponent).join("/")}`;

export function registerRoot(Root: ComponentType) {
  const renderFrame = (frame: number) =>
    renderToTree(
      <Frame.Provider value={frame}>
        <Root />
      </Frame.Provider>,
    );
  Object.assign(globalThis, { renderFrame });
  // With a host, connect as pkg/js asks. The bytes are the test tree as JSON, not SceneOps.
  const { bloodVideo } = globalThis as unknown as { bloodVideo?: { connect(project: object): void } };
  bloodVideo?.connect({
    compositions: () => [{ id: "Sample" }],
    waitingFor: () => [],
    evaluate: ({ frame }: { frame: number }) => ({
      ops: Uint8Array.from(encodeURIComponent(JSON.stringify(renderFrame(frame))), (character) => character.charCodeAt(0)),
      diagnostics: [],
    }),
  });
}
