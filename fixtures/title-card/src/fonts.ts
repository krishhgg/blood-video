import { useEffect, useState } from "react";
import { cancelRender, continueRender, delayRender, staticFile } from "remotion";

export const SANS = "Poppins";
export const SERIF = "PT Serif";

const faces = [
  { family: SANS, weight: "400", file: "fonts/Poppins-Regular.ttf" },
  { family: SANS, weight: "700", file: "fonts/Poppins-Bold.ttf" },
  { family: SERIF, weight: "400", file: "fonts/PT_Serif-Web-Regular.ttf" },
  { family: SERIF, weight: "700", file: "fonts/PT_Serif-Web-Bold.ttf" },
];

/** Holds the render until all four font files are ready to draw. */
export const useFonts = () => {
  const [handle] = useState(() => delayRender("Loading fonts"));

  useEffect(() => {
    Promise.all(
      faces.map(async ({ family, weight, file }) => {
        const face = new FontFace(family, `url(${staticFile(file)})`, { weight });
        document.fonts.add(await face.load());
      }),
    )
      .then(() => continueRender(handle))
      .catch((error) => cancelRender(error));
  }, [handle]);
};
