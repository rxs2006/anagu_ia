/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Anagu IA contributors.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { localize, localize2 } from '../../../../nls.js';
import { Action2, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { IConfigurationRegistry, Extensions as ConfigurationExtensions, ConfigurationScope } from '../../../../platform/configuration/common/configurationRegistry.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { branding } from '../../../../anagu/common/branding.js';
import { registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IViewDescriptorService, ViewContainerLocation } from '../../../common/views.js';
import { IWorkbenchLayoutService, Parts, Position } from '../../../services/layout/browser/layoutService.js';
import { IViewsService } from '../../../services/views/common/viewsService.js';
import { IExtensionService } from '../../../services/extensions/common/extensions.js';
import { ChatViewContainerId, ChatViewId } from '../../chat/browser/chat.js';
import { ANAGU_ENGINE_CONFIGURATION, ANAGU_WELCOME_COMMANDS } from '../common/anaguWelcomeConstants.js';

if (branding.isAnagu) {
	class AnaguContextContribution {
		static readonly ID = 'workbench.contrib.anaguContext';

		constructor(
			@IContextKeyService contextKeyService: IContextKeyService,
			@IExtensionService extensionService: IExtensionService,
		) {
			contextKeyService.createKey('anagu.isAnagu', true);
			void extensionService.activateByEvent('onLanguageModelChat:anagu');
		}
	}

	registerWorkbenchContribution2(AnaguContextContribution.ID, AnaguContextContribution, WorkbenchPhase.BlockRestore);

	Registry.as<IConfigurationRegistry>(ConfigurationExtensions.Configuration).registerConfiguration({
		id: 'anagu',
		title: localize('anagu.configuration.title', 'Anagu IA'),
		type: 'object',
		properties: {
			[ANAGU_ENGINE_CONFIGURATION.mode]: {
				type: 'string',
				enum: ['local', 'remote'],
				enumDescriptions: [
					localize('anagu.engine.mode.local.description', 'Executa a Engine Anagu neste computador.'),
					localize('anagu.engine.mode.remote.description', 'Conecta à mesma Engine Anagu executada em uma VPS.')
				],
				default: 'local',
				description: localize('anagu.engine.mode.description', 'Define onde a Engine e o Agente Anagu serão executados.'),
				scope: ConfigurationScope.APPLICATION_MACHINE
			},
			[ANAGU_ENGINE_CONFIGURATION.localEndpoint]: {
				type: 'string',
				default: 'http://127.0.0.1:8765',
				description: localize('anagu.engine.localEndpoint.description', 'Endereço da Engine Anagu executada neste computador.'),
				scope: ConfigurationScope.APPLICATION_MACHINE
			},
			[ANAGU_ENGINE_CONFIGURATION.remoteEndpoint]: {
				type: 'string',
				default: '',
				description: localize('anagu.engine.remoteEndpoint.description', 'Endereço HTTPS da mesma Engine Anagu executada na VPS.'),
				scope: ConfigurationScope.APPLICATION_MACHINE
			},
			[ANAGU_ENGINE_CONFIGURATION.model]: {
				type: 'string',
				default: 'qwen3:8b',
				description: localize('anagu.engine.model.description', 'Modelo de programação utilizado pela Engine Anagu.'),
				scope: ConfigurationScope.APPLICATION_MACHINE
			},
			'anagu.engine.thinking': {
				type: 'boolean',
				default: false,
				description: localize('anagu.engine.thinking.description', 'Ativa raciocínio profundo no modelo. Desative para respostas locais mais rápidas.'),
				scope: ConfigurationScope.APPLICATION_MACHINE
			},
			'anagu.completions.enabled': {
				type: 'boolean',
				default: true,
				description: localize('anagu.completions.enabled.description', 'Ativa as sugestões de código do IntelliSense Anagu no editor.'),
				scope: ConfigurationScope.APPLICATION_MACHINE
			},
			'anagu.completions.model': {
				type: 'string',
				default: 'starcoder2:3b',
				description: localize('anagu.completions.model.description', 'Modelo rápido utilizado pelas sugestões de código do IntelliSense Anagu.'),
				scope: ConfigurationScope.APPLICATION_MACHINE
			},
			'anagu.projects.directory': {
				type: 'string',
				default: '',
				description: localize('anagu.projects.directory.description', 'Pasta onde a Anagu IA cria novos projetos quando nenhum projeto está aberto.'),
				scope: ConfigurationScope.APPLICATION_MACHINE
			}
		}
	});

	registerAction2(class extends Action2 {
		constructor() {
			super({
				id: ANAGU_WELCOME_COMMANDS.configureEngine,
				title: localize2('anagu.engine.configure.action', 'Anagu IA: Configurar execução do agente'),
				f1: true
			});
		}

		override run(accessor: ServicesAccessor): void {
			const commandService = accessor.get(ICommandService);
			void commandService.executeCommand('workbench.action.openSettings', `@id:${ANAGU_ENGINE_CONFIGURATION.mode} @id:${ANAGU_ENGINE_CONFIGURATION.localEndpoint} @id:${ANAGU_ENGINE_CONFIGURATION.remoteEndpoint} @id:${ANAGU_ENGINE_CONFIGURATION.model}`);
		}
	});

	class AnaguChatLayoutContribution {
		static readonly ID = 'workbench.contrib.anaguChatLayout';

		constructor(
			@IViewDescriptorService viewDescriptorService: IViewDescriptorService,
			@IWorkbenchLayoutService layoutService: IWorkbenchLayoutService,
			@IViewsService viewsService: IViewsService,
		) {
			const chatContainer = viewDescriptorService.getViewContainerById(ChatViewContainerId);
			if (chatContainer && viewDescriptorService.getViewContainerLocation(chatContainer) !== ViewContainerLocation.Panel) {
				viewDescriptorService.moveViewContainerToLocation(chatContainer, ViewContainerLocation.Panel, undefined, AnaguChatLayoutContribution.ID);
			}

			if (layoutService.getPanelPosition() !== Position.BOTTOM) {
				layoutService.setPanelPosition(Position.BOTTOM);
			}

			layoutService.setPartHidden(false, Parts.PANEL_PART);
			void viewsService.openView(ChatViewId, false);
		}
	}

	registerWorkbenchContribution2(AnaguChatLayoutContribution.ID, AnaguChatLayoutContribution, WorkbenchPhase.AfterRestored);
}
