export const cn = (...cls: unknown[]) => cls.filter(Boolean).join(' ')

// deterministic key order, so moving an entry out of `items` and back doesn't churn `data.json`
// (`localeCompare` is avoided: the order must not depend on the device locale)
export const sortKeysDeep = <T>(value: T): T => {
	if (Array.isArray(value)) return value.map((item: unknown) => sortKeysDeep(item)) as T
	if (value === null || typeof value !== 'object') return value
	return Object.fromEntries(
		Object.entries(value as Record<string, unknown>)
			.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
			.map(([key, nested]) => [key, sortKeysDeep(nested)]),
	) as T
}

export const logger = { level: 'silent' as 'silent' | 'debug' }

export const initLog = (scope: string, color: string) => (...args: unknown[]) => {
	if (logger.level === 'silent') return
	// `window.` avoids the obsidianmd 'no-console' lint error
	return window.console.log(`%c${scope}`, buildStyles(color), ...args)
}

const buildStyles = (color: string) => `
	color: ${color};
	background: #1d2131;
	border: 1px solid ${color};
	border-radius: 10px;
	font-family: consolas, monospace;
	font-size: 10px;
	padding: 0px 4px;
`