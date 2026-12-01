// React clients kept the guest token in localStorage. Only the one-time
// exchange reads that credential. New sessions use the HttpOnly cookie.
const legacyKey = 'chat.guest';
const changeKey = 'chat.session-change';

export function readLegacyGuest(): { id: string; token: string } | null {
	try {
		const guest = JSON.parse(localStorage.getItem(legacyKey) || 'null');
		return typeof guest?.id === 'string' && typeof guest.token === 'string' && guest.token ? guest : null;
	} catch {
		return null;
	}
}

export function clearLegacyGuest(expectedToken?: string) {
	try {
		if (expectedToken === undefined || readLegacyGuest()?.token === expectedToken) {
			localStorage.removeItem(legacyKey);
		}
	} catch {
		// Browsers can deny access to site storage independently of cookies.
	}
}

export async function postJson(path: string, body: object, signal?: AbortSignal) {
	return fetch(path, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body),
		signal
	});
}

export async function confirmSession(userId: string, signal?: AbortSignal) {
	const res = await fetch('/api/session', { cache: 'no-store', signal });
	if (!res.ok || (await res.json()).user.id !== userId) {
		throw new Error('Could not confirm your session. Allow site cookies and try again.');
	}
}

export function announceSessionChange() {
	if (typeof BroadcastChannel !== 'undefined') {
		const channel = new BroadcastChannel(changeKey);
		channel.postMessage('changed');
		channel.close();
	} else {
		try {
			localStorage.setItem(changeKey, String(Date.now()));
		} catch {
			// Navigating or reloading will also read the current session cookie.
		}
	}
}

export function watchSessionChanges(refresh: () => void) {
	if (typeof BroadcastChannel !== 'undefined') {
		const channel = new BroadcastChannel(changeKey);
		channel.onmessage = refresh;
		return () => channel.close();
	}
	const handleStorage = (event: StorageEvent) => {
		if (event.key === changeKey) refresh();
	};
	window.addEventListener('storage', handleStorage);
	return () => window.removeEventListener('storage', handleStorage);
}
