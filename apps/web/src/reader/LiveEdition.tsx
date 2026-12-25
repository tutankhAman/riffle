import { useQuery } from "@tanstack/react-query";
import { createClient, createQueries } from "@riffle/api-client";
import {
	bookOrder,
	isPrepared,
	storyEdition,
	type Story,
} from "@riffle/core/catalog";
import { translations } from "@riffle/core/hindi";
import { type ReactNode } from "react";
import { useActivity } from "../library/useActivity";

const queries = createQueries();
const api = createClient(location.origin);
type Props = { story: Story; page: string; children: ReactNode };
// Bundled samples need a separate check against the published text.
async function verify(story: Story, page: string, signal: AbortSignal) {
	const book = await api.books({ id: story.bookId }).get({ fetch: { signal } });
	if (!book.data || book.data.book.title !== story.title)
		throw new Error("Missing book");
	const published = book.data.chapters;
	const chapters = page === "read" ? [story] : bookOrder(story);
	await Promise.all(
		chapters.map(async (chapter) => {
			const entry = published.find((row) => row.id === chapter.id);
			if (
				!entry ||
				entry.edition.depth !== chapter.access ||
				entry.edition.id !== storyEdition(chapter)
			)
				throw new Error("Edition changed");
			if (page === "book" || chapter.credit !== "Original") return;
			const passage = await api.editions({ id: entry.edition.id }).reader.get({
				query: { idea: chapter.id, paragraph: 1 },
				fetch: { signal },
			});
			if (
				!passage.data ||
				JSON.stringify(passage.data.en) !==
					JSON.stringify(chapter.passage.en) ||
				JSON.stringify(passage.data.hi) !==
					JSON.stringify(translations[chapter.id]?.passage)
			)
				throw new Error("Source changed");
		}),
	);
	return true;
}
function Authorized({ story, page, children }: Props) {
	useActivity(page, story);
	return children;
}
export default function LiveEdition(props: Props) {
	return isPrepared(props.story) ? (
		<Authorized {...props} />
	) : (
		<SampleEdition {...props} />
	);
}
function SampleEdition(props: Props) {
	const { story, page } = props;
	const { isError, isPending, refetch } = useQuery(
		{
			queryKey: ["edition", story.id, page],
			queryFn: ({ signal }) => verify(story, page, signal),
			gcTime: 0,
		},
		queries,
	);
	if (isPending) return <p role="status">Opening book…</p>;
	if (isError)
		return (
			<>
				<h1>Passage unavailable</h1>
				<button
					type="button"
					className="primary"
					onClick={() => void refetch()}
				>
					Retry
				</button>
			</>
		);
	return <Authorized {...props} />;
}
