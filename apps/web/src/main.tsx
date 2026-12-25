import { createRoot } from "react-dom/client";
import { createCatalog } from "./fixtures/catalog";
const root = document.getElementById("root");
if (!root) throw new Error("Missing app root");
createRoot(root).render(
	<main>
		{createCatalog()
			.feed()
			.map((story) => (
				<h2 key={story.id}>{story.title}</h2>
			))}
	</main>,
);
