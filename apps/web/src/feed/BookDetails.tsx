import { isPrepared, type Story } from "@riffle/core/catalog";
import { displayGenre } from "@riffle/core/library";
import { openLink } from "../navigation";
import { coverUrl } from "./covers";
import { synopses } from "./synopses";

export function BookDetails({ story }: { story: Story }) {
	const cover = isPrepared(story) ? coverUrl(story.bookId) : story.cover;
	const synopsis = synopses[story.bookId];
	return (
		<div className="book-margin">
			<aside className="book-details" aria-label="About the book">
				<a href={`#/book/${story.id}`} onClick={openLink}>
					{cover && <img src={cover} alt="" loading="lazy" />}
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
