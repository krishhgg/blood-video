// Films of three seconds with sounds. end-to-end.mjs knows at which sample each of them has to be heard.
import { Audio } from "@remotion/media";
import { AbsoluteFill, Composition, Sequence, staticFile, useCurrentFrame } from "remotion";

/** A flash and a click together in the first frame, in the middle and in the last frame. */
const CLICKS = [0, 45, 89];

type Files = { kind: "wav" | "mp3" };

const Clicks = ({ kind }: Files) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ backgroundColor: CLICKS.includes(frame) ? "#ffffff" : "#102d35" }}>
      {CLICKS.map((from) => (
        <Sequence key={from} from={from}>
          <Audio src={staticFile(`click.${kind}`)} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

/** Trims, a loop, a volume that changes, and another speed. The music has 15 frames, and the tone is 440 Hz at 44,100 samples a second. */
const Settings = ({ kind }: Files) => (
  <AbsoluteFill style={{ backgroundColor: "#102d35" }}>
    <Audio src={staticFile(`music.${kind}`)} trimBefore={4} trimAfter={13} volume={0.5} />
    <Sequence from={20} durationInFrames={25}>
      <Audio src={staticFile(`music.${kind}`)} loop trimBefore={3} trimAfter={11} volume={0.4} />
    </Sequence>
    <Sequence from={40}>
      <Audio src={staticFile(`music.${kind}`)} volume={(frame) => frame / 15} />
    </Sequence>
    <Sequence from={70}>
      <Audio src={staticFile(`tone.${kind}`)} playbackRate={1.5} />
    </Sequence>
  </AbsoluteFill>
);

/** The file has only 15 frames. What Remotion does in the second round was not recorded, so this is an error. */
const TooLong = () => <Audio src={staticFile("music.wav")} loop trimAfter={20} />;

const film = { width: 640, height: 360, fps: 30, durationInFrames: 90 };

export const Root = () => (
  <>
    <Composition id="Clicks" component={Clicks} {...film} defaultProps={{ kind: "wav" }} />
    <Composition id="Settings" component={Settings} {...film} defaultProps={{ kind: "wav" }} />
    <Composition id="TooLong" component={TooLong} {...film} />
  </>
);
