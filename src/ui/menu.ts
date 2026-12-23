import { Menu, TAbstractFile, TFolder } from 'obsidian'

import { ConfirmModal } from '@/ui/modal'
import type Flexplorer from '@/plugin'
import type { FolderSortOrder, SortOrder } from '@/types'

const SORT_OPTIONS: [string, SortOrder][] = [
	['Custom', 'custom'],
	['Name: A ↘ Z', 'byNameAsc'],
	['Name: Z ↘ A', 'byNameDesc'],
	['Created: new ↘ old', 'byCreatedTimeDesc'],
	['Created: old ↘ new', 'byCreatedTimeAsc'],
	['Modified: new ↘ old', 'byModifiedTimeDesc'],
	['Modified: old ↘ new', 'byModifiedTimeAsc'],
]

export function populateFileMenu(menu: Menu, file: TAbstractFile, plugin: Flexplorer): void {
	const fileSettings = plugin.orderManager.getItemSettings(file.path)

	if (file instanceof TFolder) {
		menu.addItem(item => {
			item.setTitle('Sort order').setIcon('sort-asc')
			const submenu = item.setSubmenu().setNoIcon()
			populateSortMenu(submenu, plugin, file.path)
		})
	}

	menu.addItem(item => item
		.setTitle(fileSettings.isPinned ? 'Unpin' : 'Pin')
		.setIcon(fileSettings.isPinned ? 'pin-off' : 'pin')
		.onClick(() => {
			const nextPinned = !fileSettings.isPinned
			plugin.orderManager.updateItemSettings(file.path, settings => {
				settings.isPinned = nextPinned
			})
			plugin.log(`Toggled pinned state for '${file.path}' to ${nextPinned}`)
			if (nextPinned) plugin.orderManager.move(file.path, file.path)
			void plugin.saveSettings()
			plugin.sortExplorer()
			plugin.explorerManager.syncIndicators()
		}),
	).addItem(item => item
		.setTitle(fileSettings.isHidden ? 'Unhide' : 'Hide')
		.setIcon(fileSettings.isHidden ? 'eye' : 'eye-off')
		.onClick(() => {
			const nextHidden = !fileSettings.isHidden
			plugin.orderManager.updateItemSettings(file.path, settings => {
				settings.isHidden = nextHidden
			})
			plugin.log(`Toggled hidden state for '${file.path}' to ${nextHidden}`)
			void plugin.saveSettings()
			plugin.explorerManager.syncIndicators()
		}),
	)
}

export function populateSortMenu(
	menu: Menu,
	plugin: Flexplorer,
	folderPath: string,
	onSelection?: () => void,
	doc: Document = menu.dom.ownerDocument,
): Menu {
	const folderSettings = plugin.orderManager.getFolderSettings(folderPath)
	const currentSortOrder = folderSettings.sortOrder
	const defaultSortOrder = plugin.settings.defaultSortOrder
	const defaultSortTitle = getSortOrderTitle(defaultSortOrder)
	const options: [string, FolderSortOrder][] = [
		[`Default (${defaultSortTitle})`, 'default'],
		...SORT_OPTIONS,
	]
	options.forEach(([title, sortOrder]) => {
		menu.addItem(item => item
			.setTitle(title)
			.setChecked(currentSortOrder === sortOrder)
			.onClick(() => {
				onSelection?.()
				plugin.orderManager.updateFolderSettings(folderPath, settings => {
					settings.sortOrder = sortOrder
				})
				void plugin.saveSettings()
				plugin.sortExplorer()
				plugin.explorerManager.syncIndicators()
			}),
		)
	})

	const populatedMenu = menu
		.setNoIcon()
		.addSeparator()
		.addItem(item => item.setTitle('Save as custom')
			.setDisabled(plugin.orderManager.resolveSortOrder(folderSettings) === 'custom')
			.onClick(() => {
				new ConfirmModal(
					plugin.app,
					'Save as custom',
					isConfirmed => {
						if (plugin.orderManager.resolveSortOrder(folderSettings) === 'custom' || !isConfirmed)
							return

						const folder = plugin.app.vault.getFolderByPath(folderPath)!
						const items = plugin.getExplorerView().getSortedFolderItems(folder)
						const sortedItems = plugin.orderManager.getSortedItems(folderSettings, items)

						plugin.orderManager.updateFolderSettings(folderPath, settings => {
							settings.customOrder = sortedItems.map(item => item.file.name)
							settings.sortOrder = 'custom'
						})
						void plugin.saveSettings()
						plugin.sortExplorer()
						plugin.explorerManager.syncIndicators()
					},
					'Save the current sort order as custom?',
				).open()
			}),
		)
	populatedMenu.addItem(item => item
		.setTitle('Folders first')
		.setChecked(folderSettings.foldersFirst !== false)
		.setDisabled(plugin.orderManager.resolveSortOrder(folderSettings) === 'custom')
		.onClick(() => {
			onSelection?.()
			plugin.orderManager.updateFolderSettings(folderPath, settings => {
				settings.foldersFirst = folderSettings.foldersFirst === false
			})
			void plugin.saveSettings()
			plugin.sortExplorer()
		}),
	)

	if (folderPath === '/') {
		populatedMenu.addSeparator().addItem(item => {
			item.setTitle('Set default order')
			const submenu = item.setSubmenu().setNoIcon()
			populateDefaultSortMenu(submenu, plugin, onSelection)
		}).addItem(item => item
			.setTitle('Apply to all folders')
			.onClick(() => {
				const sortOrderOptions: [string, FolderSortOrder][] = [
					[`Default (${getSortOrderTitle(plugin.settings.defaultSortOrder)})`, 'default'],
					...SORT_OPTIONS,
				]
				const foldersFirstOptions: [string, string][] = [
					['Off', 'off'],
					['On', 'on'],
				]
				new ConfirmModal(
					plugin.app,
					'Apply to all folders',
					(
						isConfirmed,
						[applySortOrder, applyFoldersFirst],
						selectedSortOrderValue,
						selectedFoldersFirstValue,
					) => {
						const selectedSortOrder = sortOrderOptions
							.find(([, value]) => value === selectedSortOrderValue)?.[1]
						if (
							!isConfirmed
							|| (!applySortOrder && !applyFoldersFirst)
							|| (applySortOrder && selectedSortOrder === undefined)
							|| (applyFoldersFirst
								&& !foldersFirstOptions.some(([, value]) => value === selectedFoldersFirstValue))
						) return

						for (const folder of plugin.app.vault.getAllLoadedFiles()) {
							if (!(folder instanceof TFolder)) continue
							plugin.orderManager.updateFolderSettings(folder.path, settings => {
								if (applySortOrder && selectedSortOrder !== undefined)
									settings.sortOrder = selectedSortOrder
								if (applyFoldersFirst)
									settings.foldersFirst = selectedFoldersFirstValue === 'on'
							})
						}

						void plugin.saveSettings()
						plugin.sortExplorer()
						plugin.explorerManager.syncIndicators()
					},
					'Select the settings to apply to all folders:',
					[],
					{
						label: 'Sort order:',
						defaultValue: 'default',
						options: sortOrderOptions,
						checkbox: { defaultChecked: false },
						applyCheckbox: { defaultChecked: false },
						rightDropdown: {
							options: foldersFirstOptions,
							defaultValue: 'on',
						},
					},
				).open()
			}),
		).addItem(item => item
			.setTitle('Show hidden')
			.setChecked(plugin.settings.showHidden)
			.onClick(() => {
				plugin.settings.showHidden = !plugin.settings.showHidden
				void plugin.saveSettings()
				doc.body.toggleClass('fp-show-hidden', plugin.settings.showHidden)
			}),
		)
	}

	return populatedMenu
}

export function populateDefaultSortMenu(
	menu: Menu,
	plugin: Flexplorer,
	onSelection?: () => void,
): Menu {
	SORT_OPTIONS.forEach(([title, sortOrder]) => {
		menu.addItem(item => item
			.setTitle(title)
			.setChecked(plugin.settings.defaultSortOrder === sortOrder)
			.onClick(() => {
				onSelection?.()
				plugin.settings.defaultSortOrder = sortOrder
				void plugin.saveSettings()
				plugin.sortExplorer()
				plugin.explorerManager.syncIndicators()
			}),
		)
	})

	return menu.setNoIcon()
}

function getSortOrderTitle(sortOrder: SortOrder): string {
	return SORT_OPTIONS.find(([, option]) => option === sortOrder)?.[0] ?? 'Custom'
}