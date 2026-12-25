import { Plugin } from 'obsidian'
import type { FileExplorerView } from 'obsidian-typings'

import { DndEngine } from '@/core/dnd-engine'
import { EmptyFoldersManager } from '@/core/empty-folders-manager'
import { ExplorerManager } from '@/core/explorer-manager'
import { HideManager } from '@/core/hide-manager'
import { OrderManager } from '@/core/order-manager'
import { Patcher } from '@/core/patcher'
import { populateFileMenu } from '@/ui/menu'
import { SettingsTab } from '@/ui/settings'
import { initLog, logger, sortKeysDeep } from '@/utils'
import type { Settings, SortOrder } from '@/types'

const DEFAULT_SETTINGS: Settings = {
	items: {},
	showHidden: false,
	hidePatterns: [],
	hideEmptyFolders: false,
	newItemPlacement: 'top',
	copyPlacement: 'above',
	persistOrderOnCreateDelete: true,
	trackFileTimestamps: true,
	showFolderSortIndicators: true,
	defaultSortOrder: 'custom',
	debugMode: !!process.env.DEV,
}

export default class Flexplorer extends Plugin {
	readonly log = initLog('PLUGIN', '#00ccff')
	declare settings: Settings

	readonly dndEngine = new DndEngine(this)
	readonly orderManager = new OrderManager(this)
	readonly hideManager = new HideManager(this)
	readonly emptyFoldersManager = new EmptyFoldersManager(this)
	readonly explorerManager = new ExplorerManager(this)
	readonly patcher = new Patcher(this)

	async onload() {
		await this.loadSettings()
		this.log('Loaded')
		this.app.workspace.onLayoutReady(() => this.init())
	}

	private init(): void {
		this.addSettingTab(new SettingsTab(this.app, this))
		this.emptyFoldersManager.observeFocus()
		this.registerVaultEventHandlers()
		this.patcher.patchVaultCopy()
		this.patcher.patchExplorerSortMenu()
		// runs before the explorer mounts, so opening it on mobile isn't blocked by a full vault sync
		this.orderManager.syncItems()

		this.explorerManager.observeViewMount((_view, el, first) => {
			if (first) {
				this.patcher.patchExplorerSorting()
				this.sortExplorer()
			}
			this.dndEngine.attach(el)
			this.explorerManager.syncIndicators()
		})

		this.log('Initialized')
	}

	onunload(): void {
		this.emptyFoldersManager.destroy()
		this.explorerManager.disconnectObservers()
		this.dndEngine.detach()
		this.patcher.unpatch()
		this.sortExplorer()
		document.body.removeClass('fp-show-hidden')
		this.log('Unloaded')
	}

	private registerVaultEventHandlers(): void {
		this.registerEvent(this.app.vault.on('create', item => {
			this.log(`Item created: '${item.path}'`)
			this.orderManager.add(item)
			this.emptyFoldersManager.handleCreate(item)
			this.explorerManager.syncIndicators()
		}))
		this.registerEvent(this.app.vault.on('rename', (item, oldPath) => {
			this.log(`Item renamed: '${oldPath}' -> '${item.path}'`)
			this.orderManager.rename(oldPath, item.path)
			this.emptyFoldersManager.handleRename(item, oldPath)
			this.explorerManager.syncIndicators()
		}))
		this.registerEvent(this.app.vault.on('delete', item => {
			this.log(`Item deleted: '${item.path}'`)
			this.orderManager.remove(item.path)
			this.emptyFoldersManager.handleDelete(item)
			this.explorerManager.syncIndicators()
		}))
		this.registerEvent(this.app.vault.on('modify', item => {
			if (this.settings.trackFileTimestamps) {
				this.orderManager.updateItemSettings(item.path, itemSettings => {
					itemSettings.mtime = Date.now()
				})
			}

			const parentPath = item.parent!.path
			const folderSettings = this.orderManager.getFolderSettings(parentPath)
			if (this.orderManager.resolveSortOrder(folderSettings).startsWith('byModifiedTime')) {
				this.log(`File modified in '${item.path}' with modified-time-based sorting, ` +
					`sorting the explorer`)
				this.sortExplorer()
			}
		}))
		this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
			this.log(`File menu opened for '${file.path}'`)
			if (file.path === '/') return this.log('Root folder menu, skipping')

			populateFileMenu(menu, file, this)
		}))
	}

	private async loadSettings(): Promise<void> {
		this.settings = { ...DEFAULT_SETTINGS, ...(await this.loadData() as Partial<Settings>) }
		this.migrateSettingsV4ToV5()
		this.orderManager.pruneAllItems()
		this.log('Settings loaded:', this.settings)

		this.syncRuntimeSettings()
	}

	private migrateSettingsV4ToV5(): void {
		const sortOrderMap: Record<string, SortOrder> = {
			byName: 'byNameAsc',
			byNameReverse: 'byNameDesc',
			byCreatedTime: 'byCreatedTimeAsc',
			byCreatedTimeReverse: 'byCreatedTimeDesc',
			byModifiedTime: 'byModifiedTimeAsc',
			byModifiedTimeReverse: 'byModifiedTimeDesc',
			custom: 'custom',
		}

		delete (this.settings as { pinnedFiles?: unknown }).pinnedFiles

		for (const itemSettings of Object.values(this.settings.items)) {
			if (!('sortOrder' in itemSettings)) continue
			const folderSettings = itemSettings
			if (folderSettings.sortOrder && folderSettings.sortOrder in sortOrderMap) {
				folderSettings.sortOrder = sortOrderMap[folderSettings.sortOrder]
			}
		}

		this.log('Migrated settings from v4 to v5')
	}

	private syncRuntimeSettings(): void {
		logger.level = this.settings.debugMode ? 'debug' : 'silent'
		document.body.toggleClass('fp-show-hidden', this.settings.showHidden)
		this.hideManager.syncRegexes()
	}

	async saveSettings(): Promise<void> {
		this.orderManager.pruneAllItems()
		await this.saveData(sortKeysDeep(this.settings))
		this.log('Settings updated:', this.settings)
	}

	async onExternalSettingsChange(): Promise<void> {
		this.log('Settings changed externally, reloading')
		await this.loadSettings()
		this.sortExplorer()
		this.explorerManager.syncIndicators()
	}

	getExplorerView(): FileExplorerView {
		return this.app.workspace.getLeavesOfType('file-explorer')[0].view as FileExplorerView
	}

	sortExplorer(): void {
		this.getExplorerView().sort()
	}
}