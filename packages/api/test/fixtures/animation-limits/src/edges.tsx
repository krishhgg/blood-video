// Animations from every frame from 0 to 89, in five frame rates. Each one is there for a little more than twice its length.
import { useLayoutEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Composition, registerRoot, useCurrentFrame, useVideoConfig } from "remotion";
/** One that ends and an endless one, with lengths in tenths of a second. */
function Own({ name, length }: { name: string; length: number }) {
  const ref = useRef<HTMLParagraphElement>(null); const [ended, end] = useState("");
  useLayoutEffect(() => {
    ref.current!.animate({ opacity: [0, 1] }, { duration: length * 100, fill: "both" }).onfinish = () => end(" ended");
    ref.current!.animate({ transform: ["translateX(0px)", "translateX(100px)"] }, { duration: length * 100, iterations: Infinity });
  }, []);
  return <p ref={ref}>{name + ended}</p>;
}
function Moved({ name, length }: { name: string; length: number }) {
  const [ended, end] = useState("");
  const timing = { duration: length / 10, ease: "linear" } as const;
  return <motion.p initial={{ opacity: 0.5, x: 0 }} animate={{ opacity: 1, x: 100 }} transition={{ opacity: timing, x: { ...timing, repeat: Infinity } }}><motion.b initial={{ opacity: 0.5 }} animate={{ opacity: 1 }} transition={timing} onAnimationComplete={() => end(" ended")}>{name + ended}</motion.b></motion.p>;
}
const all = (Kind: typeof Own) => () => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  return <>{Array.from({ length: 90 }, (_, start) => [2, 5, 10, 15].map((length) => {
    const name = start + " " + length;
    return frame >= start && (frame - start) * 10 <= 2 * length * fps + 20 ? <Kind key={name} name={name} length={length} /> : null;
  }))}</>;
};
registerRoot(() => <>{[24, 25, 30, 50, 60].map((fps) => [["Own", all(Own)], ["Moved", all(Moved)]].map(([id, component]) => <Composition key={id + "-" + fps} id={id + "-" + fps} component={component as () => null} width={6} height={4} fps={fps} durationInFrames={300} />))}</>);
