import type { FriendsRoute } from "../navigation";
import { JournalPage } from "./Friends";
import { useJournal } from "./model/storage";

export default function Preview({ route }: { route: FriendsRoute }) {
	const state = useJournal();
	return <JournalPage route={route} {...state} />;
}
