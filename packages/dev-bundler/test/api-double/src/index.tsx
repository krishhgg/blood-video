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
}
