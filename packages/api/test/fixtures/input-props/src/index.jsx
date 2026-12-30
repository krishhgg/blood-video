import { useState } from "react";
import { Composition, getInputProps, registerRoot, useCurrentFrame, useVideoConfig } from "remotion";

const early = globalThis.asksEarly ? getInputProps() : null;

const Values = ({ title }) => JSON.stringify([useCurrentFrame(), useVideoConfig().durationInFrames, title ?? null, getInputProps()]);
const Changes = () => {
  const props = getInputProps();
  props.list.push(3);
  props.title = "changed";
  return JSON.stringify([props, getInputProps()]);
};
const Remembers = () => JSON.stringify(useState(getInputProps)[0]);

/** What the module has read while it loaded, next to what a component gets. */
const Early = () => JSON.stringify([early, getInputProps()]);

const Root = () => {
  const { seconds = 1 } = getInputProps();
  return [Values, Changes, Remembers, Early].map((component) => (
    <Composition key={component.name} id={component.name} component={component} width={64} height={36} fps={30} durationInFrames={seconds * 30} defaultProps={{ title: "default", other: 1 }} />
  ));
};
registerRoot(Root);
