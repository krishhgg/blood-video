import { AbsoluteFill, Audio, Composition, staticFile } from "remotion";

const AudioAndBlur = () => (
  <AbsoluteFill style={{ backgroundColor: "#102d35", alignItems: "center", justifyContent: "center" }}>
    <Audio src={staticFile("chime.wav")} />
    <div style={{ width: 480, height: 480, backgroundColor: "#e8a35c", filter: "blur(4px) hue-rotate(90deg)" }} />
  </AbsoluteFill>
);

export const Root = () => (
  <Composition
    id="AudioAndBlur"
    component={AudioAndBlur}
    width={1280}
    height={720}
    fps={30}
    durationInFrames={60}
  />
);
