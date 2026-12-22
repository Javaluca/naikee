import { AppProvider, useApp } from './context/AppContext';
import { ThemeProvider } from './context/ThemeContext';
import { EditorPane } from './components/editor/EditorPane';
import { BucketSidebar } from './components/explorer/BucketSidebar';
import { StatusBar } from './components/layout/StatusBar';
import { WorkspaceRail } from './components/layout/WorkspaceRail';
import { SseCPromptModal } from './components/modals/SseCPromptModal';
import { MetadataInspector } from './components/panels/MetadataInspector';
import { TransferQueue } from './components/panels/TransferQueue';
import { SplitPane } from './components/ui/SplitPane';
import { ToastContainer } from './components/ui/ToastContainer';
import { CorsHelpModal } from './components/workspace/CorsHelpModal';
import { ImportExportModal } from './components/workspace/ImportExportModal';
import { LockModal } from './components/workspace/LockModal';
import { WorkspaceSettingsPage } from './components/workspace/WorkspaceSettingsPage';

function AppShell() {
  const { route } = useApp();
  const isWorkspacePage =
    route.name === 'workspace-new' ||
    route.name === 'workspace-edit' ||
    route.name === 'workspace-unlock';

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-bg-base text-text-primary">
      {/* Keep Workbench mounted so open tabs, unsaved buffers, and expanded tree nodes persist */}
      <div className={isWorkspacePage ? 'hidden' : 'flex-1 flex flex-col min-h-0 overflow-hidden'}>
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <WorkspaceRail />
          <SplitPane
            initialLeftWidth={236}
            minLeftWidth={170}
            maxLeftWidth={400}
            left={<BucketSidebar />}
            right={
              <div className="flex-1 flex flex-col min-h-0 min-w-0">
                <div className="flex-1 flex min-h-0 min-w-0 overflow-hidden">
                  <EditorPane />
                  <MetadataInspector />
                </div>
                <TransferQueue />
              </div>
            }
          />
        </div>
        <StatusBar />
      </div>

      {/* Full-screen routed workspace settings / setup / session-unlock view */}
      {isWorkspacePage && <WorkspaceSettingsPage />}

      {/* Remaining utility dialogs & notifications */}
      <LockModal />
      <ImportExportModal />
      <CorsHelpModal />
      <SseCPromptModal />
      <ToastContainer />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </ThemeProvider>
  );
}
