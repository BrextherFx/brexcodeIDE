import React from 'react';
import {
  AutoApproveBar,
  ConversationDrawer,
  SettingsCenterPanel,
  TaskHeader,
} from '@brexcode/ui-components';
import { AgentStudioView } from './components/AgentStudioView.js';
import { ChatTimeline } from './components/ChatTimeline.js';
import { HeaderBar } from './components/HeaderBar.js';
import { PromptComposer } from './components/PromptComposer.js';
import { useBrexcodeController } from './hooks/useBrexcodeController.js';

export function App(): React.JSX.Element {
  const c = useBrexcodeController();

  if (c.viewMode === 'studio') {
    return <AgentStudioView controller={c} />;
  }

  if (c.viewMode === 'models') {
    return (
      <div className="flex min-h-screen items-center justify-center overflow-y-auto bg-[#111113] p-5 text-[#ededed] antialiased">
        <div className="w-full max-w-4xl">
          <SettingsCenterPanel
            layout="wide"
            initialSection="local_server"
            models={c.models}
            localOnlyMode={c.localOnlyMode}
            credentialStatus={c.credentialStatus}
            discoveredModels={c.discoveredModels}
            testResult={c.testResult}
            systemMetrics={c.systemMetrics}
            runtime={c.localRuntime}
            autoApprove={c.autoApprove}
            pickedGgufPath={c.pickedGgufPath}
            onToggleLocalOnly={c.modelActions.toggleLocalOnly}
            onRegisterModel={c.modelActions.registerModel}
            onDeleteModel={c.modelActions.deleteModel}
            onDiscoverModels={c.modelActions.discoverModels}
            onTestModel={c.modelActions.testModel}
            onSaveCredential={c.modelActions.saveCredential}
            onUpdateRuntime={c.updateLocalRuntime}
            onRefreshMetrics={c.refreshSystemMetrics}
            onPickGgufFile={c.pickGgufFile}
            onChangeAutoApprove={c.setAutoApprove}
            onClose={c.closeModelsTab}
          />
        </div>
      </div>
    );
  }

  const hasActiveTask = c.timeline.length > 0;
  const isRunning = c.taskStatus === 'running';

  return (
    <div className="flex h-screen flex-col overflow-x-hidden bg-[#111113] text-[#ededed] antialiased">
      <HeaderBar
        localOnlyMode={c.localOnlyMode}
        taskStatus={c.taskStatus}
        hasCredential={c.hasCredential}
        hasActiveTask={hasActiveTask}
        drawer={c.drawer}
        onToggleDrawer={c.setDrawer}
        onNewTask={c.startNewTask}
        onOpenStudio={c.openAgentStudio}
      />

      {hasActiveTask && c.drawer === 'none' && (
        <TaskHeader
          taskTitle={c.taskTitle || 'Current session'}
          taskStatus={c.taskStatus}
          mode={c.mode}
          usage={c.usage}
          contextWindow={c.selectedModel?.contextWindow ?? 32768}
          toolCount={c.metrics.tools}
          patchCount={c.metrics.patches}
          statusDetail={c.statusDetail}
          onNewTask={c.startNewTask}
          onStop={c.stopRun}
        />
      )}

      {c.drawer === 'history' && (
        <ConversationDrawer
          conversations={c.conversations}
          activeConversationId={c.activeConversationId}
          onSelect={(id) => void c.loadConversation(id)}
          onCreate={c.startNewTask}
          onDelete={(id) => void c.deleteConversation(id)}
        />
      )}

      {c.drawer === 'models' && (
        <SettingsCenterPanel
          layout="compact"
          initialSection="local_server"
          models={c.models}
          localOnlyMode={c.localOnlyMode}
          credentialStatus={c.credentialStatus}
          discoveredModels={c.discoveredModels}
          testResult={c.testResult}
          systemMetrics={c.systemMetrics}
          runtime={c.localRuntime}
          autoApprove={c.autoApprove}
          pickedGgufPath={c.pickedGgufPath}
          onToggleLocalOnly={c.modelActions.toggleLocalOnly}
          onRegisterModel={c.modelActions.registerModel}
          onDeleteModel={c.modelActions.deleteModel}
          onDiscoverModels={c.modelActions.discoverModels}
          onTestModel={c.modelActions.testModel}
          onSaveCredential={c.modelActions.saveCredential}
          onUpdateRuntime={c.updateLocalRuntime}
          onRefreshMetrics={c.refreshSystemMetrics}
          onPickGgufFile={c.pickGgufFile}
          onChangeAutoApprove={c.setAutoApprove}
          onExpandTab={c.openModelsTab}
          onClose={() => c.setDrawer('none')}
        />
      )}

      <ChatTimeline
        timeline={c.timeline}
        taskStatus={c.taskStatus}
        activeModel={c.selectedModel}
        localOnlyMode={c.localOnlyMode}
        hasCredential={c.hasCredential}
        activeFile={c.activeFile}
        onQuickPrompt={(nextMode, starterPrompt) => {
          void c.executeRun(starterPrompt, { overrideMode: nextMode });
        }}
        onOpenModels={() => c.setDrawer('models')}
        onRetryLast={c.retryLast}
        onPatchAction={(action, patch) => void c.handlePatchAction(action, patch)}
        onApproveTool={c.approveToolCall}
        onDenyTool={c.denyToolCall}
      />

      <AutoApproveBar value={c.autoApprove} onChange={c.setAutoApprove} />

      <PromptComposer
        mode={c.mode}
        onModeChange={c.setMode}
        models={c.models}
        selectedModelId={c.selectedModelId}
        localOnlyMode={c.localOnlyMode}
        onSelectModel={c.setSelectedModelId}
        prompt={c.prompt}
        onPromptChange={c.setPrompt}
        onSubmit={c.submitPrompt}
        onStop={c.stopRun}
        isRunning={isRunning}
        activeFile={c.activeFile}
        attachedFiles={c.attachedFiles}
        onAttachedFilesChange={c.setAttachedFiles}
        workspaceFiles={c.workspaceFiles}
        showFilePicker={c.showFilePicker}
        onOpenFilePicker={c.openFilePicker}
        onCloseFilePicker={() => c.setShowFilePicker(false)}
        onIndexWorkspace={c.indexWorkspace}
        onRunSlashCommand={c.runSlashCommand}
      />
    </div>
  );
}
