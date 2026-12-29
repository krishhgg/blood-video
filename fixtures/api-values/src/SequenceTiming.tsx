import { type ReactNode, useRef } from "react";
import { AbsoluteFill, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { emit, plain, useReport } from "./emit";

const Probe = ({ id }: { id: string }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return <span data-probe={id} data-value={JSON.stringify(plain({ frame, durationInFrames }))} />;
};

// The composition is 60 frames long. The source text of each tree is part of the record.
const trees: Record<string, { source: string; tree: ReactNode }> = {
  root: { source: "<Probe />", tree: <Probe id="root" /> },
  default: { source: "<Sequence><Probe /></Sequence>", tree: <Sequence><Probe id="default" /></Sequence> },
  from: { source: "<Sequence from={20}><Probe /></Sequence>", tree: <Sequence from={20}><Probe id="from" /></Sequence> },
  duration: { source: "<Sequence durationInFrames={36}><Probe /></Sequence>", tree: <Sequence durationInFrames={36}><Probe id="duration" /></Sequence> },
  fromAndDuration: { source: "<Sequence from={20} durationInFrames={10}><Probe /></Sequence>", tree: <Sequence from={20} durationInFrames={10}><Probe id="fromAndDuration" /></Sequence> },
  negativeFrom: { source: "<Sequence from={-15} durationInFrames={30}><Probe /></Sequence>", tree: <Sequence from={-15} durationInFrames={30}><Probe id="negativeFrom" /></Sequence> },
  pastTheEnd: { source: "<Sequence from={50} durationInFrames={100}><Probe /></Sequence>", tree: <Sequence from={50} durationInFrames={100}><Probe id="pastTheEnd" /></Sequence> },
  neverShown: { source: "<Sequence from={-30} durationInFrames={30}><Probe /></Sequence>", tree: <Sequence from={-30} durationInFrames={30}><Probe id="neverShown" /></Sequence> },
  nested: {
    source: "<Sequence from={10}><Sequence from={15} durationInFrames={20}><Probe /></Sequence></Sequence>",
    tree: <Sequence from={10}><Sequence from={15} durationInFrames={20}><Probe id="nested" /></Sequence></Sequence>,
  },
  nestedCutByParent: {
    source: "<Sequence from={10} durationInFrames={20}><Sequence from={5} durationInFrames={100}><Probe /></Sequence></Sequence>",
    tree: <Sequence from={10} durationInFrames={20}><Sequence from={5} durationInFrames={100}><Probe id="nestedCutByParent" /></Sequence></Sequence>,
  },
  nestedNegative: {
    source: "<Sequence from={20}><Sequence from={-8} durationInFrames={20}><Probe /></Sequence></Sequence>",
    tree: <Sequence from={20}><Sequence from={-8} durationInFrames={20}><Probe id="nestedNegative" /></Sequence></Sequence>,
  },
  layoutNone: { source: "<Sequence from={20} durationInFrames={10} layout=\"none\"><Probe /></Sequence>", tree: <Sequence from={20} durationInFrames={10} layout="none"><Probe id="layoutNone" /></Sequence> },
  fractionalFrom: { source: "<Sequence from={10.5} durationInFrames={10}><Probe /></Sequence>", tree: <Sequence from={10.5} durationInFrames={10}><Probe id="fractionalFrom" /></Sequence> },
  fractionalDuration: { source: "<Sequence from={10} durationInFrames={10.5}><Probe /></Sequence>", tree: <Sequence from={10} durationInFrames={10.5}><Probe id="fractionalDuration" /></Sequence> },
  trimBefore: { source: "<Sequence from={10} trimBefore={15} durationInFrames={20}><Probe /></Sequence>", tree: <Sequence from={10} trimBefore={15} durationInFrames={20}><Probe id="trimBefore" /></Sequence> },
  freeze: { source: "<Sequence from={10} freeze={20}><Probe /></Sequence>", tree: <Sequence from={10} freeze={20}><Probe id="freeze" /></Sequence> },
};

export const SequenceTiming = () => {
  const frame = useCurrentFrame();
  const container = useRef<HTMLDivElement>(null);
  useReport(() => {
    if (frame === 0) emit({ sources: Object.fromEntries(Object.entries(trees).map(([id, { source }]) => [id, source])) });
    const observed: Record<string, unknown> = {};
    for (const id of Object.keys(trees)) {
      const node = container.current?.querySelector(`[data-probe="${id}"]`);
      observed[id] = node ? JSON.parse(node.getAttribute("data-value") ?? "null") : null;
    }
    emit({ frame, observed });
  });
  return (
    <AbsoluteFill ref={container}>
      {Object.entries(trees).map(([id, { tree }]) => (
        <AbsoluteFill key={id}>{tree}</AbsoluteFill>
      ))}
    </AbsoluteFill>
  );
};
