/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { localize, localize2 } from '../../../../nls.js';
import { branding } from '../../../../anagu/common/branding.js';

/**
 * An object holding strings shared by multiple parts of the terminal
 */
export const terminalStrings = {
	terminal: branding.isAnagu ? localize('anagu.terminal', 'Terminal') : localize('terminal', 'Terminal'),
	new: branding.isAnagu ? localize('anagu.terminal.new', 'Novo Terminal') : localize('terminal.new', 'New Terminal'),
	doNotShowAgain: branding.isAnagu ? localize('anagu.doNotShowAgain', 'Não Mostrar Novamente') : localize('doNotShowAgain', 'Do Not Show Again'),
	currentSessionCategory: branding.isAnagu ? localize('anagu.currentSessionCategory', 'sessão atual') : localize('currentSessionCategory', 'current session'),
	previousSessionCategory: branding.isAnagu ? localize('anagu.previousSessionCategory', 'sessão anterior') : localize('previousSessionCategory', 'previous session'),
	typeTask: branding.isAnagu ? localize('anagu.task', 'Tarefa') : localize('task', 'Task'),
	typeLocal: branding.isAnagu ? localize('anagu.local', 'Local') : localize('local', 'Local'),
	actionCategory: branding.isAnagu ? localize2('anagu.terminalCategory', 'Terminal') : localize2('terminalCategory', 'Terminal'),
	focus: branding.isAnagu ? localize2('anagu.focusTerminal', 'Focar Terminal') : localize2('workbench.action.terminal.focus', 'Focus Terminal'),
	focusInstance: branding.isAnagu ? localize2('anagu.focusTerminalInstance', 'Focar Terminal') : localize2('workbench.action.terminal.focusInstance', 'Focus Terminal'),
	focusAndHideAccessibleBuffer: branding.isAnagu ? localize2('anagu.focusAndHideAccessibleBuffer', 'Focar Terminal e Ocultar Buffer de Acessibilidade') : localize2('workbench.action.terminal.focusAndHideAccessibleBuffer', 'Focus Terminal and Hide Accessible Buffer'),
	kill: {
		...(branding.isAnagu ? localize2('anagu.killTerminal', 'Encerrar Terminal') : localize2('killTerminal', 'Kill Terminal')),
		short: branding.isAnagu ? localize('anagu.killTerminal.short', 'Encerrar') : localize('killTerminal.short', 'Kill'),
	},
	moveToEditor: branding.isAnagu ? localize2('anagu.moveToEditor', 'Mover Terminal para a Área do Editor') : localize2('moveToEditor', 'Move Terminal into Editor Area'),
	moveIntoNewWindow: branding.isAnagu ? localize2('anagu.moveIntoNewWindow', 'Mover Terminal para Nova Janela') : localize2('moveIntoNewWindow', 'Move Terminal into New Window'),
	newInNewWindow: branding.isAnagu ? localize2('anagu.newInNewWindow', 'Nova Janela de Terminal') : localize2('newInNewWindow', 'New Terminal Window'),
	moveToTerminalPanel: branding.isAnagu ? localize2('anagu.moveToTerminalPanel', 'Mover Terminal para o Painel') : localize2('workbench.action.terminal.moveToTerminalPanel', 'Move Terminal into Panel'),
	changeIcon: branding.isAnagu ? localize2('anagu.changeIcon', 'Alterar Ícone...') : localize2('workbench.action.terminal.changeIcon', 'Change Icon...'),
	changeColor: branding.isAnagu ? localize2('anagu.changeColor', 'Alterar Cor...') : localize2('workbench.action.terminal.changeColor', 'Change Color...'),
	split: {
		...(branding.isAnagu ? localize2('anagu.splitTerminal', 'Dividir Terminal') : localize2('splitTerminal', 'Split Terminal')),
		short: branding.isAnagu ? localize('anagu.splitTerminal.short', 'Dividir') : localize('splitTerminal.short', 'Split'),
	},
	unsplit: branding.isAnagu ? localize2('anagu.unsplitTerminal', 'Desagrupar Terminal') : localize2('unsplitTerminal', 'Unsplit Terminal'),
	rename: branding.isAnagu ? localize2('anagu.renameTerminal', 'Renomear...') : localize2('workbench.action.terminal.rename', 'Rename...'),
	toggleSizeToContentWidth: branding.isAnagu ? localize2('anagu.toggleSizeToContentWidth', 'Alternar Ajuste à Largura do Conteúdo') : localize2('workbench.action.terminal.sizeToContentWidthInstance', 'Toggle Size to Content Width'),
	focusHover: branding.isAnagu ? localize2('anagu.focusHover', 'Focar Janela de Informações') : localize2('workbench.action.terminal.focusHover', 'Focus Hover'),
	newWithCwd: branding.isAnagu ? localize2('anagu.newWithCwd', 'Criar Novo Terminal em um Diretório Personalizado') : localize2('workbench.action.terminal.newWithCwd', 'Create New Terminal Starting in a Custom Working Directory'),
	renameWithArgs: branding.isAnagu ? localize2('anagu.renameWithArgs', 'Renomear o Terminal Ativo') : localize2('workbench.action.terminal.renameWithArg', 'Rename the Currently Active Terminal'),
	scrollToPreviousCommand: branding.isAnagu ? localize2('anagu.scrollToPreviousCommand', 'Rolar até o Comando Anterior') : localize2('workbench.action.terminal.scrollToPreviousCommand', 'Scroll to Previous Command'),
	scrollToNextCommand: branding.isAnagu ? localize2('anagu.scrollToNextCommand', 'Rolar até o Próximo Comando') : localize2('workbench.action.terminal.scrollToNextCommand', 'Scroll to Next Command'),
	revealCommand: branding.isAnagu ? localize2('anagu.revealCommand', 'Revelar Comando no Terminal') : localize2('workbench.action.terminal.revealCommand', 'Reveal Command in Terminal'),
};
