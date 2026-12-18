import { TAbstractFile, TFile, TFolder } from 'obsidian'
import type { FileTreeItem, FolderTreeItem } from 'obsidian-typings'

import { initLog } from '@/utils'
import type Flexplorer from '@/plugin'
import type {
	BaseItemSettings,
	FolderSettings,
	ItemSettings,
	ResolvedFolderSettings,
	SortOrder,
} from '@/types'

const EMPTY_ITEM_SETTINGS: Readonly<BaseItemSettings> = {}
const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })

export class OrderManager {
	private readonly log = initLog('ORDER MANAGER', '#ff5000')
	private readonly pendingCopies = new Map<string, { settings: ItemSettings, sourceName?: string }>()

	constructor(private readonly plugin: Flexplorer) {}

	getItemSettings(path: string): Readonly<BaseItemSettings> {
		return this.plugin.settings.items[path] ?? EMPTY_ITEM_SETTINGS
	}

	getFolderSettings(path: string): ResolvedFolderSettings {
		const settings = this.plugin.settings.items[path] as FolderSettings | undefined
		return {
			...settings,
			isPinned: settings?.isPinned ?? false,
			isHidden: settings?.isHidden ?? false,
			customOrder: settings?.customOrder ?? [],
			sortOrder: settings?.sortOrder ?? 'default',
		}
	}

	updateItemSettings(path: string, mutate: (settings: BaseItemSettings) => void): void {
		const settings = this.plugin.settings.items[path] ?? {}
		mutate(settings)
		this.pruneItemSettings(path, settings)
	}

	updateFolderSettings(path: string, mutate: (settings: FolderSettings) => void): void {
		const settings = (this.plugin.settings.items[path] ?? {}) as FolderSettings
		mutate(settings)
		this.pruneItemSettings(path, settings)
	}

	// strips default fields and drops the entry entirely when nothing meaningful is left
	pruneAllItems(): void {
		for (const [path, itemSettings] of Object.entries(this.plugin.settings.items)) {
			this.pruneItemSettings(path, itemSettings)
		}
	}

	private pruneItemSettings(path: string, settings: ItemSettings): void {
		const record = settings as Record<string, unknown>

		if (record.isPinned === false) delete record.isPinned
		if (record.isHidden === false) delete record.isHidden
		// 'default' sort order means inheriting the plugin's global default
		if (record.sortOrder === 'default') delete record.sortOrder
		// folders-first is enabled by default when the field is absent
		if (record.foldersFirst === true) delete record.foldersFirst
		if (Array.isArray(record.customOrder) && record.customOrder.length === 0) delete record.customOrder
		for (const [key, value] of Object.entries(record)) {
			if (value === undefined) delete record[key]
		}

		if (Object.keys(record).length === 0) delete this.plugin.settings.items[path]
		else this.plugin.settings.items[path] = settings
	}

	setTrackFileTimestamps(enabled: boolean): void {
		this.plugin.settings.trackFileTimestamps = enabled
		this.clearTrackedTimestamps()

		if (!enabled) return

		for (const file of this.plugin.app.vault.getFiles()) {
			this.updateItemSettings(file.path, itemSettings => {
				itemSettings.ctime = file.stat.ctime
				itemSettings.mtime = file.stat.mtime
			})
		}
	}

	syncItems(): void {
		this.log(`Syncing tracked items with vault`)
		this.cleanUpInvalidPaths()
		if (!this.plugin.settings.trackFileTimestamps) this.clearTrackedTimestamps()
		this.sync(this.plugin.app.vault.root)
		this.pruneAllItems()
		void this.plugin.saveSettings()
	}

	private clearTrackedTimestamps(): void {
		for (const [path, itemSettings] of Object.entries(this.plugin.settings.items)) {
			delete itemSettings.ctime
			delete itemSettings.mtime
			this.pruneItemSettings(path, itemSettings)
		}
	}

	private sync(folder: TFolder): void {
		const folderPath = folder.path
		const oldSettings = this.plugin.settings.items[folderPath] as FolderSettings | undefined

		// use the raw child order: reading the displayed order requires a mounted explorer, which made the
		// first explorer open on mobile lag; the sort order can be adjusted via "Apply to all folders"
		const newChildren = folder.children.map(child => child.name)
		const oldChildren = oldSettings?.customOrder ?? []

		let mergedChildren = oldChildren.filter(p => newChildren.includes(p))
		const addedChildren = newChildren.filter(p => !oldChildren.includes(p))
		mergedChildren = this.plugin.settings.newItemPlacement === 'top'
			? [...addedChildren, ...mergedChildren]
			: [...mergedChildren, ...addedChildren]

		this.updateFolderSettings(folderPath, settings => {
			settings.customOrder = mergedChildren
		})

		for (const child of folder.children) {
			if (child instanceof TFolder) {
				this.sync(child)
				continue
			}

			if (child instanceof TFile && this.plugin.settings.trackFileTimestamps) {
				this.updateItemSettings(child.path, settings => {
					// fall back to the OS stats for items that predate the plugin's own tracking
					settings.ctime ??= child.stat.ctime
					settings.mtime ??= child.stat.mtime
				})
			}
		}
	}

	private cleanUpInvalidPaths(): void {
		for (const path of Object.keys(this.plugin.settings.items)) {
			if (!this.plugin.app.vault.getAbstractFileByPath(path)) {
				delete this.plugin.settings.items[path]
			}
		}
	}

	add(item: TAbstractFile): void {
		const insertPos = this.plugin.settings.newItemPlacement
		this.log(`Adding new item '${item.path}' at '${insertPos}'`)

		const parentPath = item.parent!.path
		const isFolder = item instanceof TFolder

		// a copied item arrives as a burst of `create` events; if its state was staged by the
		// `vault.copy` patch, restore it instead of the defaults
		const staged = this.pendingCopies.get(item.path)
		if (staged) {
			this.pendingCopies.delete(item.path)
			this.updateItemSettings(item.path, settings => {
				Object.assign(settings, staged.settings)
			})
			this.log(`Restored staged settings for copied item '${item.path}'`)
		} else if (!isFolder && this.plugin.settings.trackFileTimestamps) {
			this.updateItemSettings(item.path, settings => {
				settings.ctime = Date.now()
				settings.mtime = Date.now()
			})
		}

		if (!this.plugin.settings.trackFileTimestamps && !isFolder && item.path in this.plugin.settings.items) {
			const itemSettings = this.plugin.settings.items[item.path]
			delete itemSettings.ctime
			delete itemSettings.mtime
			this.pruneItemSettings(item.path, itemSettings)
		}

		// a copied child is already listed in the restored `customOrder` of its parent, so only
		// genuinely new items get appended, otherwise duplicates would shadow the restored order
		this.updateFolderSettings(parentPath, parentSettings => {
			parentSettings.customOrder ??= []
			if (parentSettings.customOrder.includes(item.name)) return

			const sourceName = staged?.sourceName
			if (sourceName) {
				const sourceIndex = parentSettings.customOrder.indexOf(sourceName)
				const offset = this.plugin.settings.copyPlacement === 'above' ? 0 : 1
				parentSettings.customOrder.splice(sourceIndex + offset, 0, item.name)
			} else if (insertPos === 'top') {
				parentSettings.customOrder.unshift(item.name)
			} else {
				parentSettings.customOrder.push(item.name)
			}
		})

		this.persistCreateDeleteChange()
	}

	rename(oldPath: string, newPath: string): void {
		const parentPath = this.getParentPath(newPath)
		if (this.getParentPath(oldPath) !== parentPath) return this.move(oldPath, newPath)

		const items = this.plugin.settings.items
		if (oldPath !== newPath) {
			if (oldPath in items) {
				this.log(`Renaming '${oldPath}' to '${newPath}' in place`)
				items[newPath] = items[oldPath]
				delete items[oldPath]
			} else {
				this.log(`No settings entry for the renamed item '${oldPath}', updating folder order only`)
			}
		}

		// replace the name where it is, so a rename keeps the item's position
		const parent = items[parentPath] as FolderSettings | undefined
		if (parent?.customOrder) {
			const index = parent.customOrder.indexOf(this.getName(oldPath))
			if (index !== -1) parent.customOrder[index] = this.getName(newPath)
		}

		void this.plugin.saveSettings()
		this.plugin.sortExplorer()
	}

	move(oldPath: string, newPath: string, siblingPath?: string, insertSide?: 'before' | 'after'): void {
		this.log(`Moving '${oldPath}' to '${newPath}' ${insertSide} '${siblingPath}'`)
		if (oldPath === newPath && siblingPath === newPath) return this.log('No move needed')

		const items = this.plugin.settings.items
		const fromName = this.getName(oldPath)
		const toName = this.getName(newPath)
		const fromParentPath = this.getParentPath(oldPath)
		const toParentPath = this.getParentPath(newPath)
		const parentChanged = fromParentPath !== toParentPath

		if (oldPath !== newPath && oldPath in items) {
			items[newPath] = items[oldPath]
			delete items[oldPath]
		}

		if (parentChanged) {
			const fromParent = items[fromParentPath] as FolderSettings | undefined
			if (fromParent?.customOrder) {
				fromParent.customOrder = fromParent.customOrder.filter(p => p !== fromName)
				this.pruneItemSettings(fromParentPath, fromParent)
			}

			const toParent = this.ensureFolderOrder(toParentPath)
			const toOrder = toParent.customOrder
			let insertIndex = 0
			if (siblingPath) {
				const siblingIndex = toOrder.indexOf(this.getName(siblingPath))
				insertIndex = insertSide === 'before' ? siblingIndex : siblingIndex + 1
			}
			if (!toOrder.includes(toName)) toOrder.splice(insertIndex, 0, toName)
		} else {
			const parent = this.ensureFolderOrder(fromParentPath)
			const order = parent.customOrder
			const fromIndex = order.indexOf(fromName)

			let insertIndex = 0
			if (siblingPath) {
				const siblingIndex = order.indexOf(this.getName(siblingPath))
				insertIndex = insertSide === 'before' ? siblingIndex : siblingIndex + 1
			}

			parent.customOrder = order.filter(p => {
				if (p === fromName) {
					if (fromIndex < insertIndex) insertIndex--
					return false
				}
				return true
			})

			if (!parent.customOrder.includes(toName)) parent.customOrder.splice(insertIndex, 0, toName)
		}

		void this.plugin.saveSettings()

		if (!parentChanged) {
			this.log('Directory did not change, sorting explorer')
			this.plugin.sortExplorer()
		}
	}

	private ensureFolderOrder(path: string): FolderSettings & { customOrder: string[] } {
		const items = this.plugin.settings.items
		if (!(path in items)) items[path] = {}
		const settings = items[path] as FolderSettings
		settings.customOrder ??= []
		return settings as FolderSettings & { customOrder: string[] }
	}

	remove(path: string): void {
		this.log(`Removing item '${path}'`)

		const items = this.plugin.settings.items
		const name = this.getName(path)
		const parentPath = this.getParentPath(path)

		delete items[path]
		const parentItem = items[parentPath] as FolderSettings | undefined
		if (parentItem?.customOrder) {
			parentItem.customOrder = parentItem.customOrder.filter(p => p !== name)
			this.pruneItemSettings(parentPath, parentItem)
		}

		this.persistCreateDeleteChange()
	}

	private persistCreateDeleteChange(): void {
		if (!this.plugin.settings.persistOrderOnCreateDelete)
			return this.log(`Order persistence on create/delete is disabled, skipping data.json update`)

		void this.plugin.saveSettings()
	}

	stageCopyState(sourcePath: string, copyPath: string): void {
		const items = this.plugin.settings.items
		const sourcePrefix = sourcePath === '/' ? '' : sourcePath + '/'
		const copyPrefix = copyPath === '/' ? '' : copyPath + '/'

		for (const [path, settings] of Object.entries(items)) {
			if (path !== sourcePath && !path.startsWith(sourcePrefix)) continue
			const copyItemPath = path === sourcePath ? copyPath : copyPrefix + path.slice(sourcePrefix.length)
			this.pendingCopies.set(copyItemPath, {
				settings: structuredClone(settings),
				sourceName: path === sourcePath ? this.getName(sourcePath) : undefined,
			})
		}

		this.log(`Staged copy state from '${sourcePath}' to '${copyPath}'`)
	}

	getSortedItems(
		folderSettings: FolderSettings,
		items: (FileTreeItem | FolderTreeItem)[],
	): (FileTreeItem | FolderTreeItem)[] {
		const sortOrder = this.resolveSortOrder(folderSettings)
		const customOrder = folderSettings.customOrder ?? []
		return items.slice().sort((aItem, bItem) => {
			const [a, b] = [aItem.file, bItem.file]
			const isAPinned = this.getItemSettings(a.path).isPinned ?? false
			const isBPinned = this.getItemSettings(b.path).isPinned ?? false
			if (isAPinned !== isBPinned) return isAPinned ? -1 : 1

			if (sortOrder !== 'custom' && folderSettings.foldersFirst !== false) {
				const isAFolder = a instanceof TFolder
				const isBFolder = b instanceof TFolder
				if (isAFolder !== isBFolder) return isAFolder ? -1 : 1
			}

			switch (sortOrder) {
				case 'custom': {
					const aIndex = customOrder.indexOf(a.name)
					const bIndex = customOrder.indexOf(b.name)
					if (aIndex === -1 || bIndex === -1) return this.compareByName(a, b)
					return aIndex - bIndex
				}
				case 'byNameDesc': return this.compareByName(b, a)
				case 'byCreatedTimeAsc': return this.compareByTimestamp(a, b, 'ctime', 'asc')
				case 'byCreatedTimeDesc': return this.compareByTimestamp(a, b, 'ctime', 'desc')
				case 'byModifiedTimeAsc': return this.compareByTimestamp(a, b, 'mtime', 'asc')
				case 'byModifiedTimeDesc': return this.compareByTimestamp(a, b, 'mtime', 'desc')
				case 'byNameAsc':
				default: return this.compareByName(a, b)
			}
		})
	}

	resolveSortOrder(folderSettings: FolderSettings): SortOrder {
		const sortOrder = folderSettings.sortOrder ?? 'default'
		return sortOrder === 'default'
			? this.plugin.settings.defaultSortOrder
			: sortOrder
	}

	private compareByName(a: TAbstractFile, b: TAbstractFile): number {
		return collator.compare(a.name, b.name)
	}

	private compareByTimestamp(
		a: TAbstractFile,
		b: TAbstractFile,
		type: 'ctime' | 'mtime',
		direction: 'asc' | 'desc',
	): number {
		const aTimestamp = a instanceof TFile
			? this.plugin.settings.trackFileTimestamps
				? this.getItemSettings(a.path)[type] ?? a.stat[type]
				: a.stat[type]
			: -Infinity
		const bTimestamp = b instanceof TFile
			? this.plugin.settings.trackFileTimestamps
				? this.getItemSettings(b.path)[type] ?? b.stat[type]
				: b.stat[type]
			: -Infinity
		return direction === 'asc' ? aTimestamp - bTimestamp : bTimestamp - aTimestamp
	}

	private getName(path: string): string {
		return path.substring(path.lastIndexOf('/') + 1)
	}

	private getParentPath(path: string): string {
		return path.substring(0, path.lastIndexOf('/')) || '/'
	}
}