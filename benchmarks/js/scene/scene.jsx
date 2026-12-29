// 1 stage, 3 nodes in the header, and CARDS cards of 4 nodes: 500 nodes with 124 cards. build.mjs sets
// CARDS. Every card changes on every frame.
import { createContext, useContext, useMemo } from "react";
import { easeInOut, interpolate, mix, spring } from "./animation.js";

const FPS = 30;
const DURATION = 150;
const COLUMNS = 16;

const FrameContext = createContext(0);
const useFrame = () => useContext(FrameContext);

const COLD = [38, 70, 160];
const WARM = [244, 120, 52];

function Header() {
  const frame = useFrame();
  const enter = spring(frame / FPS);
  return (
    <view style={{ left: 60, top: 40, opacity: enter }}>
      <text style={{ fontSize: 64, color: "white", transform: `translateY(${(1 - enter) * 40}px)` }}>
        Quarterly numbers
      </text>
      <text style={{ fontSize: 28, color: "#9ab" }}>{`Frame ${frame} of ${DURATION}`}</text>
    </view>
  );
}

function cardLayout(index) {
  const column = index % COLUMNS;
  const row = Math.floor(index / COLUMNS);
  return {
    left: 60 + column * 112,
    top: 200 + row * 104,
    target: 20 + ((index * 37) % 80),
    delay: column * 2 + row * 3,
  };
}

/** Every animated value of one card at one frame, without React. */
export function cardAt(index, { left, top, target, delay }, frame) {
  const local = frame - delay;
  const enter = spring(local / FPS, { stiffness: 90 + (index % 5) * 20 });
  const grow = interpolate(local, [0, 45, 90, 150], [0, 1, 0.6, 1], easeInOut);
  const drift = Math.sin((frame + index * 5) / 18) * 6;
  const value = target * grow;
  return {
    card: {
      left,
      top,
      width: 100,
      height: 92,
      opacity: interpolate(local, [0, 12], [0, 1]),
      transform: `translate(${drift}px, ${(1 - enter) * 60}px) scale(${0.6 + 0.4 * enter})`,
    },
    bar: { left: 0, top: 92 - value * 0.6, width: 40, height: value * 0.6, backgroundColor: mix(COLD, WARM, grow) },
    dot: { left: 52, top: 8, width: 24, height: 24, borderRadius: 12 * grow, transform: `rotate(${frame * 3 + index}deg)` },
    label: { left: 52, top: 60, fontSize: 18, color: "white" },
    text: `${(value + drift / 10).toFixed(1)}%`,
  };
}

function Card({ index }) {
  const frame = useFrame();
  const layout = useMemo(() => cardLayout(index), [index]);
  const { card, bar, dot, label, text } = cardAt(index, layout, frame);
  return (
    <view style={card}>
      <view style={bar} />
      <view style={dot} />
      <text style={label}>{text}</text>
    </view>
  );
}

export const CARD_LAYOUTS = Array.from({ length: CARDS }, (_, i) => cardLayout(i));
const CARD_INDEXES = Array.from({ length: CARDS }, (_, i) => i);

export function Scene({ frame }) {
  return (
    <FrameContext value={frame}>
      <view style={{ width: 1920, height: 1080, backgroundColor: mix([8, 10, 24], [20, 16, 48], frame / DURATION) }}>
        <Header />
        {CARD_INDEXES.map((i) => (
          <Card key={i} index={i} />
        ))}
      </view>
    </FrameContext>
  );
}
