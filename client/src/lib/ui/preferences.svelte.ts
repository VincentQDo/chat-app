import { getContext, setContext } from 'svelte';

const key = Symbol('chat-preferences');

class ChatPreferences {
	compact = $state(true);

	restore() {
		try {
			this.compact = localStorage.getItem('isCompact') !== 'false';
		} catch {
			// Preferences still work for this tab when site storage is disabled.
		}
	}

	setCompact(value: boolean) {
		this.compact = value;
		try {
			localStorage.setItem('isCompact', String(value));
		} catch {
			// Retain the in-memory setting.
		}
	}
}

export function provideChatPreferences() {
	return setContext(key, new ChatPreferences());
}

export function getChatPreferences() {
	return getContext<ChatPreferences>(key);
}
