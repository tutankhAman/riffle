import { SpokenWords, WordFollow } from "./SpokenWords";
import {
	createContext,
	useEffect,
	useContext,
	useState,
	type ReactNode,
} from "react";

export type Passage = {
	block: number;
	text: string;
	translation?: string;
	displayOffset?: number;
	segment?: number;
	translationOffset?: number;
	phraseCount?: number;
	offset: number;
	player: HTMLAudioElement;
};
const SpokenPassage = createContext<Passage | null>(null);
export const SpokenDispatch = createContext<(value: Passage | null) => void>(
	() => {},
);

export function FollowNarration({
	children,
	follow,
	onWord,
}: {
	children: ReactNode;
	follow?: boolean;
	onWord?: ((block: number, offset: number) => void) | undefined;
}) {
	const [passage, setPassage] = useState<Passage | null>(null);
	useEffect(() => {
		if (!follow || !passage) return;
		const mark = document.querySelector("p mark.spoken");
		if (!mark || mark.closest(".volume")) return;
		const rect = mark.getBoundingClientRect();
		if (rect.top < 160 || rect.bottom > innerHeight - 76)
			mark.scrollIntoView({ block: "center" });
	}, [follow, passage]);
	return (
		<SpokenDispatch.Provider value={setPassage}>
			<SpokenPassage.Provider value={passage}>
				<WordFollow.Provider value={onWord}>{children}</WordFollow.Provider>
			</SpokenPassage.Provider>
		</SpokenDispatch.Provider>
	);
}

export function TranslatedLine({
	line,
	block,
}: {
	line: string;
	block: number;
}) {
	const passage = useContext(SpokenPassage);
	if (
		!passage ||
		passage.block !== block ||
		!passage.translation ||
		passage.displayOffset === undefined
	)
		return line;
	const { displayOffset: offset, translation: text } = passage;
	if (!line.startsWith(text, offset)) return line;
	return (
		<>
			{line.slice(0, offset)}
			<span className="spoken-phrase">
				<SpokenWords passage={{ ...passage, text, offset }} />
			</span>
			{line.slice(offset + text.length)}
		</>
	);
}

export function SpokenLine({
	trimStart = 0,
	excerpt,
	line,
	block,
}: {
	line: string;
	trimStart?: number;
	excerpt?: { from: number; to: number } | undefined;
	block: number | undefined;
}) {
	const passage = useContext(SpokenPassage);
	function slice(start: number, end = line.length) {
		if (start >= end) return "";
		if (!excerpt || excerpt.from >= end || excerpt.to <= start)
			return line.slice(start, end);
		const from = Math.max(start, excerpt.from),
			to = Math.min(end, excerpt.to);
		return (
			<>
				{line.slice(start, from)}
				<mark className="card-excerpt">{line.slice(from, to)}</mark>
				{line.slice(to, end)}
			</>
		);
	}
	if (
		!passage ||
		passage.block !== block ||
		passage.offset + passage.text.length <= trimStart ||
		!line.startsWith(passage.text, passage.offset)
	)
		return slice(trimStart);
	return (
		<>
			{slice(trimStart, passage.offset)}
			{passage.translation ? (
				<mark className="spoken" aria-current="true">
					{passage.text.slice(Math.max(0, trimStart - passage.offset))}
				</mark>
			) : (
				<SpokenWords
					passage={passage}
					trim={Math.max(0, trimStart - passage.offset)}
				/>
			)}
			{slice(passage.offset + passage.text.length)}
		</>
	);
}
