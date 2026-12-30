// Films of three seconds with sounds. end-to-end.mjs knows at which sample each of them has to be heard.
import { Audio } from "@remotion/media";
import { AbsoluteFill, Composition, Sequence, staticFile, useCurrentFrame } from "remotion";

/** A flash and a click together in the first frame, in the middle and in the last frame. */
const CLICKS = [0, 45, 89];

const Clicks = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ backgroundColor: CLICKS.includes(frame) ? "#ffffff" : "#102d35" }}>
      {CLICKS.map((from) => (
        <Sequence key={from} from={from}>
          <Audio src={staticFile("click.wav")} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

/** Trims, a loop, a volume that changes, and another speed. music.wav has 15 frames, and tone.wav is 440 Hz at 44,100 samples a second. */
const Settings = () => (
  <AbsoluteFill style={{ backgroundColor: "#102d35" }}>
    <Audio src={staticFile("music.wav")} trimBefore={4} trimAfter={13} volume={0.5} />
    <Sequence from={20} durationInFrames={25}>
      <Audio src={staticFile("music.wav")} loop trimBefore={3} trimAfter={11} volume={0.4} />
    </Sequence>
    <Sequence from={40}>
      <Audio src={staticFile("music.wav")} volume={(frame) => frame / 15} />
    </Sequence>
    <Sequence from={70}>
      <Audio src={staticFile("tone.wav")} playbackRate={1.5} />
    </Sequence>
  </AbsoluteFill>
);

/** The file has only 15 frames. What Remotion does in the second round was not recorded, so this is an error. */
const TooLong = () => <Audio src={staticFile("music.wav")} loop trimAfter={20} />;

const film = { width: 640, height: 360, fps: 30, durationInFrames: 90 };

export const Root = () => (
  <>
    <Composition id="Clicks" component={Clicks} {...film} />
    <Composition id="Settings" component={Settings} {...film} />
    <Composition id="TooLong" component={TooLong} {...film} />
  </>
);
