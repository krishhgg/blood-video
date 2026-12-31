import { useEffect, useState } from "react";
import { cancelRender, continueRender, delayRender, staticFile } from "remotion";

export const SANS = "Poppins";

const faces = [
  { weight: "400", file: "fonts/Poppins-Regular.ttf" },
  { weight: "700", file: "fonts/Poppins-Bold.ttf" },
];

/** Holds the render until both font files are ready to draw. */
export const useFonts = () => {
  const [handle] = useState(() => delayRender("Loading fonts"));

  useEffect(() => {
    Promise.all(
      faces.map(async ({ weight, file }) => {
        const face = new FontFace(SANS, `url(${staticFile(file)})`, { weight });
        document.fonts.add(await face.load());
      }),
    )
      .then(() => continueRender(handle))
      .catch((error) => cancelRender(error));
  }, [handle]);
};
