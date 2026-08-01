/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { localize } from '../../../../nls.js';
import { MenuId, MenuRegistry } from '../../../../platform/actions/common/actions.js';
import { IsMacNativeContext } from '../../../../platform/contextkey/common/contextkeys.js';
import { branding } from '../../../../anagu/common/branding.js';

MenuRegistry.appendMenuItem(MenuId.MenubarMainMenu, {
	submenu: MenuId.MenubarFileMenu,
	title: {
		value: branding.isAnagu ? branding.menu.file : 'File',
		original: 'File',
		mnemonicTitle: branding.isAnagu
			? localize(
				{ key: 'mFile', comment: ['&& denotes a mnemonic'] },
				"&&Arquivo"
			)
			: localize(
				{ key: 'mFile', comment: ['&& denotes a mnemonic'] },
				"&&File"
			)
	},
	order: 1
});

MenuRegistry.appendMenuItem(MenuId.MenubarMainMenu, {
	submenu: MenuId.MenubarEditMenu,
	title: {
		value: branding.isAnagu ? branding.menu.edit : 'Edit',
		original: 'Edit',
		mnemonicTitle: branding.isAnagu
			? localize(
				{ key: 'mEdit', comment: ['&& denotes a mnemonic'] },
				"&&Editar"
			)
			: localize(
				{ key: 'mEdit', comment: ['&& denotes a mnemonic'] },
				"&&Edit"
			)
	},
	order: 2
});

MenuRegistry.appendMenuItem(MenuId.MenubarMainMenu, {
	submenu: MenuId.MenubarSelectionMenu,
	title: {
		value: branding.isAnagu ? branding.menu.selection : 'Selection',
		original: 'Selection',
		mnemonicTitle: branding.isAnagu
			? localize(
				{ key: 'mSelection', comment: ['&& denotes a mnemonic'] },
				"&&Seleção"
			)
			: localize(
				{ key: 'mSelection', comment: ['&& denotes a mnemonic'] },
				"&&Selection"
			)
	},
	order: 3
});

MenuRegistry.appendMenuItem(MenuId.MenubarMainMenu, {
	submenu: MenuId.MenubarViewMenu,
	title: {
		value: branding.isAnagu ? branding.menu.view : 'View',
		original: 'View',
		mnemonicTitle: branding.isAnagu
			? localize(
				{ key: 'mView', comment: ['&& denotes a mnemonic'] },
				"E&&xibir"
			)
			: localize(
				{ key: 'mView', comment: ['&& denotes a mnemonic'] },
				"&&View"
			)
	},
	order: 4
});

MenuRegistry.appendMenuItem(MenuId.MenubarMainMenu, {
	submenu: MenuId.MenubarGoMenu,
	title: {
		value: branding.isAnagu ? branding.menu.go : 'Go',
		original: 'Go',
		mnemonicTitle: branding.isAnagu
			? localize(
				{ key: 'mGoto', comment: ['&& denotes a mnemonic'] },
				"&&Ir"
			)
			: localize(
				{ key: 'mGoto', comment: ['&& denotes a mnemonic'] },
				"&&Go"
			)
	},
	order: 5
});

MenuRegistry.appendMenuItem(MenuId.MenubarMainMenu, {
	submenu: MenuId.MenubarTerminalMenu,
	title: {
		value: branding.isAnagu ? branding.menu.terminal : 'Terminal',
		original: 'Terminal',
		mnemonicTitle: localize(
			{ key: 'mTerminal', comment: ['&& denotes a mnemonic'] },
			"&&Terminal"
		)
	},
	order: 7
});

MenuRegistry.appendMenuItem(MenuId.MenubarMainMenu, {
	submenu: MenuId.MenubarHelpMenu,
	title: {
		value: branding.isAnagu ? branding.menu.help : 'Help',
		original: 'Help',
		mnemonicTitle: branding.isAnagu
			? localize(
				{ key: 'mHelp', comment: ['&& denotes a mnemonic'] },
				"&&Ajuda"
			)
			: localize(
				{ key: 'mHelp', comment: ['&& denotes a mnemonic'] },
				"&&Help"
			)
	},
	order: 8
});

MenuRegistry.appendMenuItem(MenuId.MenubarMainMenu, {
	submenu: MenuId.MenubarPreferencesMenu,
	title: {
		value: branding.isAnagu ? branding.menu.preferences : 'Preferences',
		original: 'Preferences',
		mnemonicTitle: branding.isAnagu
			? localize(
				{ key: 'mPreferences', comment: ['&& denotes a mnemonic'] },
				"&&Preferências"
			)
			: localize(
				{ key: 'mPreferences', comment: ['&& denotes a mnemonic'] },
				"&&Preferences"
			)
	},
	when: IsMacNativeContext,
	order: 9
});