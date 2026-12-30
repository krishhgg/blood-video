import { useState } from "react";
import { Composition, getInputProps, registerRoot, useCurrentFrame, useVideoConfig } from "remotion";

if (globalThis.asksEarly) globalThis.early = getInputProps();

const Values = ({ title }) => JSON.stringify([useCurrentFrame(), useVideoConfig().durationInFrames, title ?? null, getInputProps()]);
const Changes = () => {
  const props = getInputProps();
  props.list.push(3);
  props.title = "changed";
  return JSON.stringify([props, getInputProps()]);
};
const Remembers = () => JSON.stringify(useState(getInputProps)[0]);

const Root = () => {
  const { seconds = 1 } = getInputProps();
  return [Values, Changes, Remembers].map((component) => (
    <Composition key={component.name} id={component.name} component={component} width={64} height={36} fps={30} durationInFrames={seconds * 30} defaultProps={{ title: "default", other: 1 }} />
  ));
};
registerRoot(Root);
