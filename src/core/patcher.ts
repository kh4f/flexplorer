import { Menu, MenuItem, Vault } from 'obsidian'
import type { FileExplorerView } from 'obsidian-typings'

import { populateSortMenu } from '@/ui/menu'
import { initLog } from '@/utils'
import type Flexplorer from '@/plugin'
import type { FolderSettings } from '@/types'

export class Patcher {
	private readonly log = initLog('PATCHER', '#988bff')

	private unpatchExplorerSorting: (() => void) | null = null
	private unpatchExplorerSortMenu: (() => void) | null = null
	private unpatchVaultCopy: (() => void) | null = null

	constructor(private readonly plugin: Flexplorer) {}

	patchVaultCopy(): void {
		const plugin = this.plugin
		const log = this.log

		const vaultProto = Vault.prototype as { copy: Vault['copy'] }
		const origCopy = vaultProto.copy

		vaultProto.copy = async function (file, newPath) {
			log(`Item copied: '${file.path}' -> '${newPath}'`)
			plugin.orderManager.stageCopyState(file.path, newPath)
			const copy = await origCopy.call(this, file, newPath)
			// the copy's DOM items exist only after all its `create` events are processed
			plugin.explorerManager.syncIndicators()
			return copy
		}

		this.unpatchVaultCopy = () => vaultProto.copy = origCopy
		this.log('Vault copy patched')
	}

	patchExplorerSorting(): void {
		const plugin = this.plugin

		const explorerProto = Object.getPrototypeOf(plugin.getExplorerView()) as FileExplorerView
		// eslint-disable-next-line @typescript-eslint/unbound-method -- intentional prototype patching
		const origGetSortedFolderItems = explorerProto.getSortedFolderItems

		explorerProto.getSortedFolderItems = function (folder) {
			const origSorted = origGetSortedFolderItems.call(this, folder)
			const folderSettings = plugin.settings.items[folder.path] as FolderSettings
			return plugin.orderManager.getSortedItems(folderSettings, origSorted)
		}

		this.unpatchExplorerSorting = () => explorerProto.getSortedFolderItems = origGetSortedFolderItems
		this.log('Explorer patched')
	}

	patchExplorerSortMenu(): void {
		const plugin = this.plugin
		const log = this.log

		const sortOptionTitle = i18next.t('plugins.file-explorer.label-sort-a-to-z')
		// eslint-disable-next-line @typescript-eslint/unbound-method -- intentional prototype patching
		const origShowAtPosition = Menu.prototype.showAtPosition
		Menu.prototype.showAtPosition = function (position, doc) {
			if (!isRootSortMenu(this)) return origShowAtPosition.call(this, position, doc)

			log('Root sort menu intercepted')
			return origShowAtPosition.call(createCustomSortMenu(), position, doc)
		}

		this.unpatchExplorerSortMenu = () => Menu.prototype.showAtPosition = origShowAtPosition
		this.log('Explorer sort menu patched')

		function isRootSortMenu(menu: Menu): boolean {
			const parentEl = (menu as Menu & { parentEl?: HTMLElement }).parentEl
			const isFileExplorerMenu = parentEl?.closest('[data-type="file-explorer"]')
			const hasSortOption = menu.items.some(item =>
				item instanceof MenuItem && item.titleEl.textContent === sortOptionTitle,
			)
			return !!isFileExplorerMenu && hasSortOption
		}

		function createCustomSortMenu(): Menu {
			const folderSettings = plugin.settings.items['/'] as FolderSettings
			return populateSortMenu(new Menu(), folderSettings.sortOrder, plugin, '/', folderSettings)
				.addItem(item => item.setTitle('Show hidden')
					.setChecked(plugin.settings.showHidden)
					.onClick(() => {
						plugin.settings.showHidden = !plugin.settings.showHidden
						void plugin.saveSettings()
						document.body.toggleClass('fp-show-hidden', plugin.settings.showHidden)
					}),
				)
		}
	}

	unpatch(): void {
		this.unpatchExplorerSorting?.()
		this.unpatchExplorerSortMenu?.()
		this.unpatchVaultCopy?.()
		this.log('Patches removed')
	}
}