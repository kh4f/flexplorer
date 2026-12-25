export interface Settings {
	items: Record<string, ItemSettings>
	showHidden: boolean
	hidePatterns: string[]
	hideEmptyFolders: boolean
	newItemPlacement: 'top' | 'bottom'
	copyPlacement: 'above' | 'below'
	persistOrderOnCreateDelete: boolean
	trackFileTimestamps: boolean
	showFolderSortIndicators: boolean
	defaultSortOrder: SortOrder
	debugMode: boolean
}

export type ItemSettings = BaseItemSettings | FolderSettings
export interface BaseItemSettings {
	isPinned?: boolean
	isHidden?: boolean
	ctime?: number
	mtime?: number
}
export interface FolderSettings extends BaseItemSettings {
	customOrder?: string[]
	sortOrder?: FolderSortOrder
	foldersFirst?: boolean
}
export interface ResolvedFolderSettings extends FolderSettings {
	customOrder: string[]
	sortOrder: FolderSortOrder
}

export type FolderSortOrder = SortOrder | 'default'

export type SortOrder =
	| 'custom'
	| 'byNameAsc'
	| 'byNameDesc'
	| 'byCreatedTimeAsc'
	| 'byCreatedTimeDesc'
	| 'byModifiedTimeAsc'
	| 'byModifiedTimeDesc'