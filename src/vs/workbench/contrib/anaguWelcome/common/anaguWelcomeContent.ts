/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Anagu IA contributors.
 *  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import { localize } from '../../../../nls.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { registerIcon } from '../../../../platform/theme/common/iconRegistry.js';
import type {
BuiltinGettingStartedCategory,
BuiltinGettingStartedStartEntry
} from '../../welcomeGettingStarted/common/gettingStartedContent.js';

const anaguSetupIcon = registerIcon(
'anagu-welcome-setup',
Codicon.sparkle,
localize('anagu-welcome-setup-icon', 'Ícone da categoria de configuração do Anagu IA')
);

export const anaguStartEntries: BuiltinGettingStartedStartEntry[] = [
{
id: 'anagu.newFile',
title: localize('anagu.welcome.newFile.title', 'Novo arquivo...'),
description: localize('anagu.welcome.newFile.description', 'Crie um novo arquivo para começar.'),
icon: Codicon.newFile,
content: {
type: 'startEntry',
command: 'command:welcome.showNewFileEntries'
}
},
{
id: 'anagu.openFolder',
title: localize('anagu.welcome.openFolder.title', 'Abrir projeto...'),
description: localize('anagu.welcome.openFolder.description', 'Abra uma pasta de projeto existente.'),
icon: Codicon.folderOpened,
when: '!isWeb',
content: {
type: 'startEntry',
command: 'command:workbench.action.files.openFolder'
}
},
{
id: 'anagu.cloneRepository',
title: localize('anagu.welcome.cloneRepository.title', 'Clonar repositório...'),
description: localize('anagu.welcome.cloneRepository.description', 'Clone um repositório remoto para sua máquina.'),
icon: Codicon.sourceControl,
when: 'config.git.enabled && !git.missing',
content: {
type: 'startEntry',
command: 'command:git.clone'
}
},
{
id: 'anagu.configureEngine',
title: localize('anagu.welcome.configureEngine.title', 'Configurar Engine Anagu'),
description: localize('anagu.welcome.configureEngine.description', 'Defina a conexão local ou remota da Engine Anagu.'),
icon: Codicon.serverEnvironment,
content: {
type: 'startEntry',
command: 'command:anagu.engine.configure'
}
},
{
id: 'anagu.openChat',
title: localize('anagu.welcome.openChat.title', 'Abrir Anagu Chat'),
description: localize('anagu.welcome.openChat.description', 'Converse com a inteligência do Anagu IA.'),
icon: Codicon.chatSparkle,
content: {
type: 'startEntry',
command: 'command:anagu.chat.open'
}
}
];

export const anaguWalkthroughs: BuiltinGettingStartedCategory[] = [
{
id: 'AnaguSetup',
title: localize('anagu.welcome.setup.title', 'Comece com o Anagu IA'),
description: localize(
'anagu.welcome.setup.description',
'Configure o ambiente, conecte a Engine e prepare sua experiência de desenvolvimento.'
),
isFeatured: true,
icon: anaguSetupIcon,
when: '!isWeb',
walkthroughPageTitle: localize('anagu.welcome.setup.pageTitle', 'Configuração inicial do Anagu IA'),
content: {
type: 'steps',
steps: [
{
id: 'anaguConfigureEngine',
title: localize('anagu.welcome.step.engine.title', 'Configurar a Engine Anagu'),
description: localize(
'anagu.welcome.step.engine.description',
'Escolha entre execução local ou conexão com uma Engine remota.\n[Configurar Engine](command:anagu.engine.configure)'
),
media: {
type: 'svg',
altText: localize('anagu.welcome.step.engine.alt', 'Configuração da Engine Anagu'),
path: 'empty.svg'
}
},
{
id: 'anaguSelectTheme',
title: localize('anagu.welcome.step.theme.title', 'Escolher o tema'),
description: localize(
'anagu.welcome.step.theme.description',
'Selecione o tema que melhor combina com seu ambiente de trabalho.\n[Escolher tema](command:workbench.action.selectTheme)'
),
completionEvents: [
'onSettingChanged:workbench.colorTheme',
'onCommand:workbench.action.selectTheme'
],
media: {
type: 'svg',
altText: localize('anagu.welcome.step.theme.alt', 'Seleção de tema do Anagu IA'),
path: 'empty.svg'
}
},
{
id: 'anaguOpenChat',
title: localize('anagu.welcome.step.chat.title', 'Abrir o Anagu Chat'),
description: localize(
'anagu.welcome.step.chat.description',
'Inicie uma conversa com a IA para analisar seu projeto, planejar tarefas e gerar código.\n[Abrir Chat](command:anagu.chat.open)'
),
media: {
type: 'svg',
altText: localize('anagu.welcome.step.chat.alt', 'Anagu Chat'),
path: 'empty.svg'
}
}
]
}
}
];
