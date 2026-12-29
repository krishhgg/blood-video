import "./styles/base.css";
import { Circle } from "@remotion/shapes";
import commonjs from "commonjs-dep";
import { Badge } from "esm-dep";
import { AbsoluteFill, staticFile, useCurrentFrame } from "remotion";
import { Title } from "@/Title";
import copy from "./lib/copy.json";
import logo from "./images/logo (1).svg";
import styles from "./styles/title.module.css";

export const Root = () => {
  const frame = useCurrentFrame();
  if (frame === 13) throw new Error("frame 13 is broken");
  return (
    <AbsoluteFill>
      <Title text={copy.title} />
      <img className={styles.logo} src={logo} /><img src={staticFile("nested/a b.txt")} />
      <Circle radius={commonjs.double(frame)} />
      é<Badge label={process.env.REMOTION_TITLE ?? "missing"} />
    </AbsoluteFill>
  );
};
