import { openLink } from "./navigation";
import icon from "./riffle-icon.svg";

export function Logo() {
	return (
		<a
			className="logo"
			href="#/discover"
			aria-label="Riffle"
			onClick={openLink}
		>
			<img src={icon} width="21" height="21" alt="" />
			<span>Riffle</span>
		</a>
	);
}
