import type { Action, Journal } from "../types";
import { initial, invitee, me, readers } from "./sample";
import { friends, sharedDays } from "./stats";

function goal(journal: Journal, id: string, days: number) {
	const goals = { ...journal.goals };
	if (days) goals[id] = days;
	else delete goals[id];
	return goals;
}

export function collect(journal: Journal): Journal {
	const earned = new Set([...initial.earned, ...journal.earned]);
	if (journal.cheered.length) earned.add("cheer");
	if (journal.referred.length) earned.add("letter");
	for (const friend of friends(journal)) {
		const target = journal.goals[friend.id];
		if (target && sharedDays(friend, journal) >= target) earned.add("cup");
	}
	return { ...journal, earned: [...earned] };
}

export function apply(journal: Journal, action: Action): Journal {
	const next = update(journal, action);
	return next === journal || next === initial ? next : collect(next);
}

function update(journal: Journal, action: Action): Journal {
	if (action.type === "reset") return initial;
	if (action.type === "rotate") return journal;
	if (action.type === "log") {
		const { minutes } = action;
		if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440)
			return journal;
		return { ...journal, todayMinutes: minutes };
	}
	if (action.type === "share")
		return {
			...journal,
			sharing: { ...journal.sharing, [action.field]: action.enabled },
		};
	const { id, type } = action;
	const reader = readers.find((person) => person.id === id);
	if (!reader || reader === me) return journal;
	const { friends, incoming, outgoing, blocked, reminded, cheered } = journal;
	const without = (list: readonly string[]) =>
		list.filter((person) => person !== id);
	if (type === "unblock") return { ...journal, blocked: without(blocked) };
	if (blocked.includes(id)) return journal;

	const friend = friends.includes(id);
	switch (type) {
		case "request":
			if (friend || outgoing.includes(id) || incoming.includes(id))
				return journal;
			return { ...journal, outgoing: [...outgoing, id] };
		case "cancel":
			return { ...journal, outgoing: without(outgoing) };
		case "decline":
			return { ...journal, incoming: without(incoming) };
		case "accept":
			if (!incoming.includes(id)) return journal;
			return {
				...journal,
				incoming: without(incoming),
				friends: [...friends, id],
			};
		case "join":
			if (id !== invitee.id || friend) return journal;
			return {
				...journal,
				outgoing: without(outgoing),
				friends: [...friends, id],
				referred: [id],
			};
		case "block":
		case "remove":
			if (type === "remove" && !friend) return journal;
			return {
				...journal,
				friends: without(friends),
				incoming: without(incoming),
				outgoing: without(outgoing),
				blocked: type === "block" ? [...blocked, id] : blocked,
				goals: goal(journal, id, 0),
				cheered: without(cheered),
				reminded: without(reminded),
				referred: without(journal.referred),
			};
		case "cheer":
			if (!friend) return journal;
			return {
				...journal,
				cheered: cheered.includes(id) ? without(cheered) : [...cheered, id],
			};
		case "remind":
			if (!journal.goals[id] || reader.days.at(-2) || reminded.includes(id))
				return journal;
			return { ...journal, reminded: [...reminded, id] };
		case "goal":
			if (
				!friend ||
				!Number.isInteger(action.days) ||
				action.days < 0 ||
				action.days > 7
			)
				return journal;
			return { ...journal, goals: goal(journal, id, action.days) };
	}
}
