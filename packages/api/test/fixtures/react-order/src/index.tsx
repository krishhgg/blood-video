// @ts-nocheck
import { useEffect, useState } from "react";
import { Composition, registerRoot } from "remotion";
import { scenes } from "./scenes";

const Endless = () => {
  const [n, set] = useState(0);
  useEffect(() => set(n + 1), [n]);
  return n;
};
registerRoot(() => Object.entries({ ...scenes, Endless }).map(([id, component]) => <Composition key={id} id={id} component={component} width={64} height={40} fps={30} durationInFrames={9} />));
