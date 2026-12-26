import { artUrl } from "./art";
export function illustration(bookId: string) {
	return artUrl(bookId, "prints");
}
