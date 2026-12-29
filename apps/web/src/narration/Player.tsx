import { discoverLanguage } from "@riffle/core/languages";
import { BookPlayer } from "./BookPlayer";
import { account } from "../account/port";
import { isPrepared, type Story } from "@riffle/core/catalog";
import { currentData } from "../library/session";
import { SamplePlayer } from "./SamplePlayer";
export { switchText } from "./SamplePlayer";
type Props = { story: Story; layer: "hook" | "read" };
export function Player({ story, layer }: Props) {
	const { taste } = currentData();
	const locale = discoverLanguage(taste);
	if (isPrepared(story))
		return import.meta.env?.VITE_RIFFLE_READER_ONLY === "true" ||
			layer === "hook" ? null : (
			<BookPlayer
				story={story}
				locale={locale}
				voice={taste.readerVoice}
				key={
					story.editionId +
					":" +
					(taste.readerVoice ?? "girish") +
					":" +
					locale +
					":" +
					(account?.snapshot.epoch ?? "guest")
				}
			/>
		);
	return <SamplePlayer story={story} layer={layer} />;
}
