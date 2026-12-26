import {
	createContext,
	useEffect,
	useContext,
	useState,
	type ReactNode,
} from "react";

export type Passage = { block: number; text: string; offset: number };
const SpokenPassage = createContext<Passage | null>(null);
export const SpokenDispatch = createContext<(value: Passage | null) => void>(
	() => {},
);

export function FollowNarration({
	children,
	follow,
}: {
	children: ReactNode;
	follow?: boolean;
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
				{children}
			</SpokenPassage.Provider>
		</SpokenDispatch.Provider>
	);
}

export function SpokenLine({
	trimStart = 0,
	line,
	block,
}: {
	line: string;
	trimStart?: number;
	block: number | undefined;
}) {
	const passage = useContext(SpokenPassage);
	if (
		!passage ||
		passage.block !== block ||
		passage.offset + passage.text.length <= trimStart ||
		!line.startsWith(passage.text, passage.offset)
	)
		return line.slice(trimStart);
	return (
		<>
			{line.slice(trimStart, passage.offset)}
			<mark className="spoken" aria-current="true">
				{passage.text.slice(Math.max(0, trimStart - passage.offset))}
			</mark>
			{line.slice(passage.offset + passage.text.length)}
		</>
	);
}
