import { AbsoluteFill, Audio, Composition, Sequence, staticFile } from "remotion";

const LateAudio = () => (
  <AbsoluteFill style={{ backgroundColor: "#102d35", alignItems: "center", justifyContent: "center" }}>
    <div style={{ width: 480, height: 480, backgroundColor: "#e8a35c" }} />
    <Sequence from={30}>
      <Audio src={staticFile("chime.wav")} />
    </Sequence>
  </AbsoluteFill>
);

export const Root = () => (
  <Composition
    id="LateAudio"
    component={LateAudio}
    width={1280}
    height={720}
    fps={30}
    durationInFrames={60}
  />
);
