import { Menu, TAbstractFile, TFolder } from 'obsidian'

import { ConfirmModal } from '@/ui/modal'
import type Flexplorer from '@/plugin'
import type { FolderSettings, FolderSortOrder, SortOrder } from '@/types'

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
	const fileSettings = plugin.settings.items[file.path]

	if (file instanceof TFolder) {
		const folderSettings = fileSettings as FolderSettings
		menu.addItem(item => {
			item.setTitle('Sort order').setIcon('sort-asc')
			const submenu = item.setSubmenu().setNoIcon()
			populateSortMenu(submenu, folderSettings.sortOrder, plugin, file.path, folderSettings)
		})
	}

	menu.addItem(item => item
		.setTitle(fileSettings.isPinned ? 'Unpin' : 'Pin')
		.setIcon(fileSettings.isPinned ? 'pin-off' : 'pin')
		.onClick(() => {
			fileSettings.isPinned = !fileSettings.isPinned
			plugin.log(`Toggled pinned state for '${file.path}' to ${fileSettings.isPinned}`)
			if (fileSettings.isPinned) plugin.orderManager.move(file.path, file.path)
			void plugin.saveSettings()
			plugin.sortExplorer()
			plugin.explorerManager.syncIndicators()
		}),
	).addItem(item => item
		.setTitle(fileSettings.isHidden ? 'Unhide' : 'Hide')
		.setIcon(fileSettings.isHidden ? 'eye' : 'eye-off')
		.onClick(() => {
			fileSettings.isHidden = !fileSettings.isHidden
			plugin.log(`Toggled hidden state for '${file.path}' to ${fileSettings.isHidden}`)
			void plugin.saveSettings()
			plugin.explorerManager.syncIndicators()
		}),
	)
}

export function populateSortMenu(
	menu: Menu,
	currentSortOrder: FolderSortOrder,
	plugin: Flexplorer,
	folderPath: string,
	folderSettings: FolderSettings,
	onSelection?: () => void,
): Menu {
	const defaultSortOrder = plugin.settings.defaultSortOrder
	const defaultSortTitle = getSortOrderTitle(defaultSortOrder)
	const defaultSortOption = SORT_OPTIONS.find(([, sortOrder]) => sortOrder === defaultSortOrder)
	const defaultModeOption: [string, FolderSortOrder] = [`${defaultSortTitle} (default)`, 'default']
	const isInheritingDefault = currentSortOrder === 'default'
	const options: [string, FolderSortOrder][] = SORT_OPTIONS.map(([title, sortOrder]) => {
		if (sortOrder !== defaultSortOrder || !isInheritingDefault) return [title, sortOrder]
		return defaultModeOption
	})
	if (isInheritingDefault) {
		if (defaultSortOption) options.push(defaultSortOption)
	} else {
		options.push(defaultModeOption)
	}
	options.forEach(([title, sortOrder]) => {
		menu.addItem(item => item
			.setTitle(title)
			.setChecked(currentSortOrder === sortOrder)
			.onClick(() => {
				onSelection?.()
				folderSettings.sortOrder = sortOrder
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

						folderSettings.customOrder = sortedItems.map(item => item.file.name)
						folderSettings.sortOrder = 'custom'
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
			folderSettings.foldersFirst = folderSettings.foldersFirst === false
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
					[`${getSortOrderTitle(plugin.settings.defaultSortOrder)} (default)`, 'default'],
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

						for (const itemSettings of Object.values(plugin.settings.items)) {
							if ('sortOrder' in itemSettings) {
								if (applySortOrder && selectedSortOrder !== undefined)
									itemSettings.sortOrder = selectedSortOrder
								if (applyFoldersFirst)
									itemSettings.foldersFirst = selectedFoldersFirstValue === 'on'
							}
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