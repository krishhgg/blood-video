import { useRef } from "react";
import { AbsoluteFill, Freeze, useCurrentFrame } from "remotion";
import { MotionBoxes } from "../../motion/src/MotionBoxes";
import { emit, useReport } from "./emit";

/**
 * The boxes of fixtures/motion, but at frame n of the video they show frame `order[n]`. Reports what the browser made of each box.
 * No getBoundingClientRect(): the page of a render was seen to be far off the screen while its first frame is built.
 */
export const MotionFrames = ({ order }: { order: number[] }) => {
  const frame = order[useCurrentFrame()]!;
  const container = useRef<HTMLDivElement>(null);
  useReport(() => {
    const boxes = [...container.current!.querySelectorAll<HTMLElement>(":scope > div > div")].map((box) => {
      const { transform, opacity } = getComputedStyle(box);
      return { style: box.getAttribute("style"), computed: { transform, opacity }, box: { x: box.offsetLeft, y: box.offsetTop, width: box.offsetWidth, height: box.offsetHeight } };
    });
    emit({ frame, boxes });
  });
  return (
    <AbsoluteFill ref={container}>
      <Freeze frame={frame}>
        <MotionBoxes />
      </Freeze>
    </AbsoluteFill>
  );
};
