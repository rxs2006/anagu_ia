/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { URI } from '../../../../../../../base/common/uri.js';
import { Location } from '../../../../../../../editor/common/languages.js';
import { Range } from '../../../../../../../editor/common/core/range.js';
import { ITaskSummary } from '../../../../../tasks/common/taskService.js';
import { localize } from '../../../../../../../nls.js';
import { OutputMonitorState } from '../monitoring/types.js';
import { MarkdownString } from '../../../../../../../base/common/htmlContent.js';
import { branding } from '../../../../../../../anagu/common/branding.js';

export function toolResultDetailsFromResponse(terminalResults: { output: string; resources?: ILinkLocation[] }[]): (URI | Location)[] {
	return Array.from(new Map(
		terminalResults
			.flatMap(r =>
				r.resources?.filter(res => res.uri).map(res => {
					const range = res.range;
					const item = range !== undefined ? { uri: res.uri, range } : res.uri;
					const key = range !== undefined
						? `${res.uri.toString()}-${range.toString()}`
						: `${res.uri.toString()}`;
					return [key, item] as [string, URI | Location];
				}) ?? []
			)
	).values());
}

export function toolResultMessageFromResponse(result: ITaskSummary | undefined, taskLabel: string, toolResultDetails: (URI | Location)[], terminalResults: { output: string; resources?: ILinkLocation[]; state: OutputMonitorState }[], getOutputTool?: boolean, isBackground?: boolean): MarkdownString {
	if (branding.isAnagu) {
		const problemCount = toolResultDetails.length;
		if (result?.exitCode) {
			return new MarkdownString(localize('anagu.copilotChat.taskFailedWithExitCode', 'A tarefa `{0}` falhou com o código de saída {1}.', taskLabel, result.exitCode));
		}
		if (getOutputTool) {
			return problemCount
				? new MarkdownString(problemCount === 1
					? localize('anagu.copilotChat.gotTaskOutputWithProblem', 'Saída obtida para a tarefa `{0}` com `{1}` problema', taskLabel, problemCount)
					: localize('anagu.copilotChat.gotTaskOutputWithProblems', 'Saída obtida para a tarefa `{0}` com `{1}` problemas', taskLabel, problemCount))
				: new MarkdownString(localize('anagu.copilotChat.gotTaskOutput', 'Saída obtida para a tarefa `{0}`', taskLabel));
		}
		if (terminalResults.every(r => r.state === OutputMonitorState.Idle)) {
			return new MarkdownString(problemCount
				? (problemCount === 1
					? localize('anagu.copilotChat.taskFinishedWithProblem', 'A tarefa `{0}` foi concluída com `{1}` problema', taskLabel, problemCount)
					: localize('anagu.copilotChat.taskFinishedWithProblems', 'A tarefa `{0}` foi concluída com `{1}` problemas', taskLabel, problemCount))
				: localize('anagu.copilotChat.taskFinished', 'A tarefa `{0}` foi concluída', taskLabel));
		}
		if (isBackground) {
			return new MarkdownString(problemCount
				? (problemCount === 1
					? localize('anagu.copilotChat.taskStartedInBackgroundWithProblem', 'A tarefa `{0}` foi iniciada, continuará em segundo plano e tem `{1}` problema', taskLabel, problemCount)
					: localize('anagu.copilotChat.taskStartedInBackgroundWithProblems', 'A tarefa `{0}` foi iniciada, continuará em segundo plano e tem `{1}` problemas', taskLabel, problemCount))
				: localize('anagu.copilotChat.taskStartedInBackground', 'A tarefa `{0}` foi iniciada e continuará em segundo plano', taskLabel));
		}
		return new MarkdownString(problemCount
			? (problemCount === 1
				? localize('anagu.copilotChat.taskStartedWithProblem', 'A tarefa `{0}` foi iniciada com `{1}` problema', taskLabel, problemCount)
				: localize('anagu.copilotChat.taskStartedWithProblems', 'A tarefa `{0}` foi iniciada com `{1}` problemas', taskLabel, problemCount))
			: localize('anagu.copilotChat.taskStarted', 'A tarefa `{0}` foi iniciada', taskLabel));
	}

	let resultSummary = '';
	if (result?.exitCode) {
		resultSummary = localize('copilotChat.taskFailedWithExitCode', 'Task `{0}` failed with exit code {1}.', taskLabel, result.exitCode);
	} else {
		resultSummary += `\`${taskLabel}\` task `;
		const problemCount = toolResultDetails.length;
		if (getOutputTool) {
			return problemCount ? new MarkdownString(`Got output for ${resultSummary} with \`${problemCount}\` problem${problemCount === 1 ? '' : 's'}`) : new MarkdownString(`Got output for ${resultSummary}`);
		} else {
			const problemCount = toolResultDetails.length;
			resultSummary += terminalResults.every(r => r.state === OutputMonitorState.Idle)
				? (problemCount
					? `finished with \`${problemCount}\` problem${problemCount === 1 ? '' : 's'}`
					: 'finished')
				: (isBackground
					? (problemCount
						? `started and will continue to run in the background with \`${problemCount}\` problem${problemCount === 1 ? '' : 's'}`
						: 'started and will continue to run in the background')
					: (problemCount
						? `started with \`${problemCount}\` problem${problemCount === 1 ? '' : 's'}`
						: 'started'));
		}
	}
	return new MarkdownString(resultSummary);
}

export interface ILinkLocation { uri: URI; range?: Range }
