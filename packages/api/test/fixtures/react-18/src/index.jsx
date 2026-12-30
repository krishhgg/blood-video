import { Composition, registerRoot } from "remotion";
import { cases, Gives } from "./cases.jsx";

/** Gets a default and has something to report, so the report shows whether its place in the source was kept. */
const Reports = ({ text }, context) => <p>{`${text} ${context?.color}`}</p>;
Reports.defaultProps = { text: "default" };
Reports.contextTypes = { color: () => null };
const Place = () => <Gives><Reports /></Gives>;

const compositions = Object.entries({ ...cases, Place }).map(([id, component]) => <Composition key={id} id={id} component={component} width={100} height={100} fps={30} durationInFrames={10} />);
registerRoot(() => <>{compositions}</>);
