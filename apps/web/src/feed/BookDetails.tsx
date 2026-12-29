import { ResponsiveCover } from "./ResponsiveCover";
import { isPrepared, type Story } from "@riffle/core/catalog";
import { displayGenre } from "@riffle/core/library";
import { openLink } from "../navigation";
import { coverUrl } from "./covers";
import { useState } from "react";
import { PreparedCover } from "../reader/PreparedCover";
import { synopses } from "./synopses";

import type { Slot } from "./PrivateCard";
import { PrivateCover } from "../library/PrivateCover";
import { defaults } from "../library/private";

export function BookDetails({ story }: { story: Story | Slot }) {
	if ("idea" in story) {
		const { item } = story;
		const details = item.details ?? defaults(item.title);
		const genre = details.genre.replace("-", " ");
		return (
			<div className="book-margin">
				<aside className="book-details" aria-label="About the book">
					<a href={"/library/" + item.id} onClick={openLink}>
						<PrivateCover details={details} />
						<strong>{item.title}</strong>
					</a>
					<div>
						{details.author || item.format.toUpperCase()}
						<span>{genre[0]?.toUpperCase() + genre.slice(1)}</span>
					</div>
					<p className="private-synopsis">
						{item.cardInfo?.synopsis ||
							item.format.toUpperCase() + " · About " + item.pages + " pages"}
					</p>
				</aside>
			</div>
		);
	}
	return <ClassicDetails story={story} />;
}
function ClassicDetails({ story }: { story: Story }) {
	const cover = isPrepared(story) ? coverUrl(story.bookId) : story.cover;
	const [failed, setFailed] = useState<string>();
	const synopsis = synopses[story.bookId];
	return (
		<div className="book-margin">
			<aside className="book-details" aria-label="About the book">
				<a href={`/book/${story.id}`} onClick={openLink}>
					{isPrepared(story) && (!cover || failed === cover) ? (
						<PreparedCover story={story} size="thumbnail" />
					) : (
						cover && (
							<ResponsiveCover
								id={story.bookId}
								src={cover}
								onError={() => setFailed(cover)}
							/>
						)
					)}
					<strong>{story.title}</strong>
				</a>
				<div>
					{story.author}
					<span>
						{isPrepared(story) ? displayGenre(story.genre) : story.genre}
					</span>
				</div>
				{synopsis && <p>{synopsis}</p>}
			</aside>
		</div>
	);
}
