import { Menu, MenuItem, Vault } from 'obsidian'
import type { FileExplorerView } from 'obsidian-typings'

import { populateSortMenu } from '@/ui/menu'
import { initLog } from '@/utils'
import type Flexplorer from '@/plugin'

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
			const folderSettings = plugin.orderManager.getFolderSettings(folder.path)
			return plugin.orderManager.getSortedItems(folderSettings, origSorted)
		}

		this.unpatchExplorerSorting = () => explorerProto.getSortedFolderItems = origGetSortedFolderItems
		this.log('Explorer patched')
	}

	patchExplorerSortMenu(): void {
		const plugin = this.plugin
		const log = this.log
		const changeSortTitle = i18next.t('plugins.file-explorer.action-change-sort')

		// eslint-disable-next-line @typescript-eslint/unbound-method -- intentional prototype patching
		const origShowAtPosition = Menu.prototype.showAtPosition

		Menu.prototype.showAtPosition = function (position, doc) {
			const parentEl = this.parentEl
			if (!parentEl || !isInFileExplorer(parentEl))
				return origShowAtPosition.call(this, position, doc)

			// on desktop, identify the icon-only Sort button by its aria-label
			if (parentEl.getAttribute('aria-label') === changeSortTitle) {
				log('Custom sort menu opened')
				return origShowAtPosition.call(createCustomSortMenu(parentEl.ownerDocument), position, doc)
			}

			// on mobile, the File Explorer sort action is nested in the view's More options menu;
			// replace that item's submenu while leaving the surrounding menu intact
			const sortItem = this.items.find((item): item is MenuItem =>
				item instanceof MenuItem && item.titleEl.textContent === changeSortTitle,
			)
			if (sortItem?.submenu) {
				const customMenu = createCustomSortMenu(parentEl.ownerDocument)
				Object.assign(customMenu, { ownerItem: sortItem })
				sortItem.submenu = customMenu
				log('Custom sort submenu prepared')
				return origShowAtPosition.call(this, position, doc)
			}

			return origShowAtPosition.call(this, position, doc)
		}

		this.unpatchExplorerSortMenu = () => Menu.prototype.showAtPosition = origShowAtPosition
		this.log('Explorer sort menu patched')

		function isInFileExplorer(element: HTMLElement): boolean {
			const drawerContainer = element.closest<HTMLElement>('.workspace-drawer-active-tab-container')
			const explorerEl = plugin.getExplorerView().containerEl
			// mobile drawer menu buttons sit outside the view but share its active tab container
			return explorerEl.contains(element) || !!drawerContainer?.contains(explorerEl)
		}

		function createCustomSortMenu(doc: Document): Menu {
			return populateSortMenu(new Menu(), plugin, '/')
				.addItem(item => item.setTitle('Show hidden')
					.setChecked(plugin.settings.showHidden)
					.onClick(() => {
						plugin.settings.showHidden = !plugin.settings.showHidden
						void plugin.saveSettings()
						doc.body.toggleClass('fp-show-hidden', plugin.settings.showHidden)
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