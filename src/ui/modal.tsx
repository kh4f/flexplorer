import { App, Modal, Setting } from 'obsidian'

interface ConfirmModalCheckbox {
	label: string
	defaultChecked?: boolean
}

interface ConfirmModalDropdown {
	label?: string
	options: [string, string][]
	defaultValue: string
	checkbox?: {
		defaultChecked?: boolean
	}
	applyCheckbox?: {
		defaultChecked?: boolean
	}
	rightDropdown?: {
		options: [string, string][]
		defaultValue: string
	}
}

export class ConfirmModal extends Modal {
	constructor(
		app: App,
		title: string,
		private readonly onSubmit: (
			isConfirmed: boolean,
			checkboxValues: boolean[],
			dropdownValue?: string,
			rightDropdownValue?: string,
		) => void,
		message: string,
		checkboxes: ConfirmModalCheckbox[] = [],
		dropdown?: ConfirmModalDropdown,
	) {
		super(app)

		this.setTitle(title)
		this.setContent(message)

		const checkboxValues = [
			...(dropdown?.checkbox ? [dropdown.checkbox.defaultChecked ?? false] : []),
			...(dropdown?.applyCheckbox ? [dropdown.applyCheckbox.defaultChecked ?? false] : []),
			...checkboxes.map(checkbox => checkbox.defaultChecked ?? false),
		]
		const applyCheckboxIndex = dropdown?.checkbox ? 1 : 0
		const dropdownCheckboxCount = applyCheckboxIndex + (dropdown?.applyCheckbox ? 1 : 0)

		let dropdownValue = dropdown?.defaultValue
		let rightDropdownValue = dropdown?.rightDropdown?.defaultValue
		if (dropdown) {
			const dropdownLabel = this.contentEl.createDiv({
				cls: 'fp-modal-setting-row',
			})
			const sortOrderLabel = dropdown.checkbox
				? dropdownLabel.createEl('label', { cls: 'fp-modal-setting-checkbox' })
				: dropdownLabel
			if (dropdown.checkbox) {
				const checkbox = sortOrderLabel.createEl('input', {
					attr: { type: 'checkbox' },
				})
				checkbox.checked = checkboxValues[0]
				checkbox.addEventListener('change', () => checkboxValues[0] = checkbox.checked)
			}
			if (dropdown.label) {
				sortOrderLabel.createSpan({ text: dropdown.label, cls: 'fp-modal-setting-label' })
			}
			const select = dropdownLabel.createEl('select', { cls: 'dropdown' })
			dropdown.options.forEach(([label, value]) => {
				select.createEl('option', { text: label, attr: { value } })
			})
			select.value = dropdown.defaultValue
			select.addEventListener('change', () => dropdownValue = select.value)
			if (dropdown.applyCheckbox || dropdown.rightDropdown) {
				const toggleRow = this.contentEl.createDiv({ cls: 'fp-modal-setting-row' })
				const rightDropdown = dropdown.rightDropdown
				if (dropdown.applyCheckbox) {
					const applyLabel = toggleRow.createEl('label', { cls: 'fp-modal-setting-checkbox' })
					const checkbox = applyLabel.createEl('input', {
						attr: { type: 'checkbox' },
					})
					checkbox.checked = checkboxValues[applyCheckboxIndex]
					checkbox.addEventListener(
						'change',
						() => checkboxValues[applyCheckboxIndex] = checkbox.checked,
					)
					applyLabel.createSpan({
						text: 'Folders first:',
						cls: 'fp-modal-setting-label',
					})
				}
				if (rightDropdown) {
					const select = toggleRow.createEl('select', { cls: 'dropdown' })
					rightDropdown.options.forEach(([label, value]) => {
						select.createEl('option', { text: label, attr: { value } })
					})
					select.value = rightDropdown.defaultValue
					select.addEventListener('change', () => rightDropdownValue = select.value)
				}
			}
		}

		checkboxes.forEach((checkboxOption, index) => {
			const checkboxLabel = this.contentEl.createEl('label', { cls: 'fp-modal-checkbox' })

			const checkbox = checkboxLabel.createEl('input', {
				attr: { type: 'checkbox' },
			})
			const checkboxIndex = index + dropdownCheckboxCount
			checkbox.checked = checkboxValues[checkboxIndex]
			checkbox.addEventListener('change', () => checkboxValues[checkboxIndex] = checkbox.checked)

			checkboxLabel.createSpan({ text: checkboxOption.label })
		})

		new Setting(this.contentEl)
			.setClass('fp-modal-buttons')
			.addButton(btn => btn
				.setButtonText('Yes')
				.setCta()
				.onClick(() => {
					this.onSubmit(true, checkboxValues, dropdownValue, rightDropdownValue)
					this.close()
				}),
			).addButton(btn => btn
				.setButtonText('No')
				.onClick(() => {
					this.onSubmit(false, checkboxValues, dropdownValue, rightDropdownValue)
					this.close()
				}),
			)
	}
}

void `css
.fp-modal-checkbox {
	display: flex;
	align-items: center;
	gap: var(--size-4-1);
	margin: var(--size-4-3) 0;
	cursor: pointer;
}

.fp-modal-setting-row {
	display: flex;
	align-items: center;
	justify-content: flex-start;
	gap: var(--size-4-2);
	margin: var(--size-4-3) 0;

	& select {
		max-width: 65%;
	}
}

.fp-modal-setting-label {
	align-self: center;
}

.fp-modal-setting-checkbox {
	display: flex;
	align-items: center;
	gap: var(--size-4-1);
	white-space: nowrap;
	cursor: pointer;
}

.fp-modal-setting-checkbox input {
	cursor: pointer;
}

.modal:not(.mod-settings) .setting-item.fp-modal-buttons:not(.setting-item-heading) {
	border-top: none;
}
`