import { Film } from "./Film";
import { Composition } from "remotion";
import { Design } from "./Composition";
import cues from "../../cues.json";
export const RemotionRoot = () => (
	<>
		<Composition
			id="Riffle-Style"
			component={Design}
			width={1920}
			height={1080}
			fps={cues.fps}
			durationInFrames={cues.frames}
		/>
		<Composition
			id="Riffle"
			component={Film}
			width={1920}
			height={1080}
			fps={cues.fps}
			durationInFrames={cues.frames}
		/>
	</>
);
