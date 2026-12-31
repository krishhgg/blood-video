// Which scales that a script runs are told with BV5013.
import { motion } from "motion/react";
import { type CSSProperties, type ReactNode, useLayoutEffect, useRef } from "react";
import { Composition, registerRoot, useCurrentFrame } from "remotion";

function Go({ scale = false, from = "scale(1)", duration = 200, style, children }: { scale?: boolean; from?: string; duration?: number; style?: CSSProperties; children?: ReactNode }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => void ref.current!.animate({ transform: scale ? [from, "scale(2)"] : ["translateX(0px)", "translateX(9px)"] }, { duration }), []);
  return <p ref={ref} style={style}>{children}</p>;
}
const scenes: Record<string, () => ReactNode> = {
  letters: () => <Go scale><i>a</i></Go>,
  background: () => <Go scale style={{ background: "red" }} />,
  border: () => <Go scale><i style={{ borderTop: "1px solid red" }} /></Go>,
  picture: () => <Go scale><svg /></Go>,
  motion: () => <motion.p initial={{ scale: 0.5 }} animate={{ scale: 1 }}>a</motion.p>,
  empty: () => <Go scale style={{ width: 5 }}><i> </i></Go>,
  emptyWithSheet: () => <Go scale />,
  move: () => <Go>a</Go>,
  same: () => <Go scale from="scale(2)">a</Go>,
  noTime: () => <Go scale duration={0}>a</Go>,
  style: () => <p style={{ transform: `scale(${1 + useCurrentFrame()})` }}>a</p>,
};
registerRoot(() => <>{Object.entries(scenes).map(([id, component]) => <Composition key={id} id={id} component={component} width={6} height={4} fps={30} durationInFrames={10} />)}</>);
