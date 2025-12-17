import React, { useState, useCallback, useEffect } from 'react';
import { RefreshCw, Layers, ScanSearch, ChevronDown, ChevronUp, Settings2, LayoutDashboard, History, LogOut, ChevronLeft, ChevronRight } from 'lucide-react';
import { FileUpload } from './components/FileUpload';
import { Button } from './components/Button';
import { ResultsTable } from './components/ResultsTable';
import { NotificationBubble } from './components/NotificationBubble';
import { HistoryList } from './components/HistoryList';
import { compareDatasets } from './services/excelService';
import { ComparisonResult, HistoryItem } from './types';

type View = 'dashboard' | 'history';

const App: React.FC = () => {
  const [view, setView] = useState<View>('dashboard');
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  // Load history on mount
  useEffect(() => {
    const saved = localStorage.getItem('reconciliation_history');
    if (saved) {
      try {
        setHistory(JSON.parse(saved));
      } catch (e) {
        console.error('Failed to parse history', e);
      }
    }
  }, []);

  const saveToHistory = (result: ComparisonResult, fileName1: string, fileName2: string) => {
    const newItem: HistoryItem = {
      id: Date.now().toString(),
      timestamp: Date.now(),
      fileName1,
      fileName2,
      result
    };
    
    const updated = [newItem, ...history];
    setHistory(updated);
    localStorage.setItem('reconciliation_history', JSON.stringify(updated));
  };

  const deleteFromHistory = (id: string) => {
    const updated = history.filter(h => h.id !== id);
    setHistory(updated);
    localStorage.setItem('reconciliation_history', JSON.stringify(updated));
  };

  const [file1, setFile1] = useState<File | null>(null);
  const [file2, setFile2] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  
  const [results, setResults] = useState<ComparisonResult | null>(null);
  
  const [showNotification, setShowNotification] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Panel state: Default open
  const [isPanelOpen, setIsPanelOpen] = useState(true);

  const handleReset = useCallback(() => {
    setFile1(null);
    setFile2(null);
    setResults(null);
    setShowNotification(false);
    setError(null);
    setIsPanelOpen(true); // Re-open panel on reset
  }, []);

  const handleCompare = async () => {
    if (!file1 || !file2) return;

    setIsProcessing(true);
    setError(null);
    setShowNotification(false);
    setResults(null);

    try {
      // Artificial delay to show loading state for better UX
      await new Promise(resolve => setTimeout(resolve, 600));

      const result = await compareDatasets(file1, file2);
      
      if (result.rows.length > 0) {
        setResults(result);
        setIsPanelOpen(false); // Auto-minimize on success
        saveToHistory(result, file1.name, file2.name); // Save to history automatically
      } else {
        setShowNotification(true);
      }
    } catch (err) {
      console.error(err);
      setError("Failed to process files. Please ensure they are valid Excel (.xlsx) files.");
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="flex h-screen bg-slate-50 font-sans overflow-hidden">
      
      {/* Sidebar Navigation */}
      <aside className={`${isSidebarCollapsed ? 'w-20' : 'w-64'} bg-slate-900 text-white flex-shrink-0 flex flex-col shadow-xl z-50 transition-all duration-300 ease-in-out`}>
        <div className={`p-6 flex items-center ${isSidebarCollapsed ? 'justify-center px-2' : 'gap-3'} border-b border-slate-800 transition-all`}>
          <div className="bg-gradient-to-br from-indigo-500 to-violet-500 p-2 rounded-lg shadow-lg flex-shrink-0">
            <Layers className="w-6 h-6 text-white" />
          </div>
          <h1 className={`text-lg font-bold tracking-tight whitespace-nowrap overflow-hidden transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0' : 'w-auto opacity-100'}`}>
            Smart Data
          </h1>
        </div>

        <nav className="flex-1 p-4 space-y-2 overflow-y-auto overflow-x-hidden">
          <button
            onClick={() => setView('dashboard')}
            title={isSidebarCollapsed ? "Dashboard" : ""}
            className={`w-full flex items-center ${isSidebarCollapsed ? 'justify-center px-0' : 'gap-3 px-4'} py-3 rounded-xl transition-all duration-200 ${
              view === 'dashboard' 
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-900/20' 
                : 'text-slate-400 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <LayoutDashboard className="w-5 h-5 flex-shrink-0" />
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 hidden' : 'w-auto opacity-100'}`}>Dashboard</span>
          </button>

          <button
            onClick={() => setView('history')}
            title={isSidebarCollapsed ? "History" : ""}
            className={`w-full flex items-center ${isSidebarCollapsed ? 'justify-center px-0' : 'gap-3 px-4'} py-3 rounded-xl transition-all duration-200 relative ${
              view === 'history' 
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-900/20' 
                : 'text-slate-400 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <History className="w-5 h-5 flex-shrink-0" />
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 hidden' : 'w-auto opacity-100'}`}>History</span>
            
            {history.length > 0 && (
              <span className={`absolute ${isSidebarCollapsed ? 'top-2 right-2 w-2.5 h-2.5 p-0' : 'relative ml-auto py-0.5 px-2'} bg-slate-700 text-slate-300 rounded-full text-xs flex items-center justify-center transition-all`}>
                {isSidebarCollapsed ? '' : history.length}
              </span>
            )}
          </button>
        </nav>

        {/* Toggle Collapse Button */}
        <button 
          onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          className="p-4 border-t border-slate-800 hover:bg-slate-800 transition-colors flex items-center justify-center text-slate-500 hover:text-white"
          aria-label={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {isSidebarCollapsed ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />}
        </button>

        <div className={`p-4 border-t border-slate-800 text-xs text-slate-500 text-center whitespace-nowrap overflow-hidden transition-all duration-300 ${isSidebarCollapsed ? 'opacity-0 h-0 p-0' : 'opacity-100'}`}>
          Payment Reconciliation Tool v2.0
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        
        {/* Mobile-style Header (mostly for context) */}
        <header className="bg-white border-b border-slate-200 shadow-sm h-16 flex items-center justify-between px-8 flex-shrink-0">
          <h2 className="text-xl font-semibold text-slate-800">
            {view === 'dashboard' ? 'New Reconciliation' : 'Saved Reports'}
          </h2>
          {view === 'dashboard' && (
             <Button 
                variant="outline" 
                onClick={handleReset}
                className="text-sm border-slate-300 hover:border-slate-400 text-slate-600 h-9"
              >
                <RefreshCw className="w-4 h-4" />
                Reset Form
              </Button>
          )}
        </header>

        {/* Scrollable Main Content */}
        <main className="flex-1 overflow-y-auto bg-slate-50 p-6 md:p-8">
          <div className="max-w-7xl mx-auto">
            
            {view === 'dashboard' ? (
              <div className="space-y-8 animate-fade-in">
                {/* Collapsible Control Panel */}
                <section className={`bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden transition-all duration-300 ease-in-out ${isPanelOpen ? 'ring-2 ring-indigo-50/50' : ''}`}>
                  {/* Panel Header / Toggle */}
                  <div 
                    onClick={() => setIsPanelOpen(!isPanelOpen)}
                    className="w-full px-6 py-4 bg-slate-50/50 border-b border-slate-100 flex items-center justify-between cursor-pointer hover:bg-slate-50 transition-colors select-none"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`p-1.5 rounded-md transition-colors ${isPanelOpen ? 'bg-indigo-100 text-indigo-600' : 'bg-slate-200 text-slate-500'}`}>
                        <Settings2 className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="font-semibold text-slate-800">Payment Reconciliation</h2>
                        {!isPanelOpen && results && (
                          <p className="text-xs text-slate-500 mt-0.5">
                            Viewing {results.rows.length} matches • Click to expand
                          </p>
                        )}
                      </div>
                    </div>
                    <button className="text-slate-400 hover:text-indigo-600 transition-colors">
                      {isPanelOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                    </button>
                  </div>

                  {/* Panel Content */}
                  <div className={`transition-all duration-300 ease-in-out ${isPanelOpen ? 'max-h-[800px] opacity-100' : 'max-h-0 opacity-0 overflow-hidden'}`}>
                    <div className="p-6 md:p-10">
                      <div className="text-center mb-8">
                        <h2 className="text-2xl font-bold text-slate-800 mb-2">Payment Reconciliation</h2>
                        <p className="text-slate-500 max-w-2xl mx-auto leading-relaxed">
                          Links <strong>Opayo</strong> and <strong>Credit Card Reconciliation</strong> files by code.
                          <br />
                          <span className="block mt-3 text-sm">
                            Finds the <strong>Authorisation</strong> code in Reconciliation, and then pulls the data from <strong className="text-indigo-600">Column D</strong> of that exact row.
                          </span>
                        </p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 relative max-w-5xl mx-auto">
                        
                        <div className="space-y-3">
                          <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                            <span className="flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 text-slate-600 text-xs">1</span>
                            Opayo (VPS Authcode + Amount)
                          </div>
                          <FileUpload 
                            label="" 
                            file={file1} 
                            onFileSelect={setFile1} 
                          />
                        </div>

                        {/* Visual Connector */}
                        <div className="hidden md:flex absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 pointer-events-none">
                          <div className="bg-white p-3 rounded-full border border-slate-200 shadow-md text-indigo-500">
                            <ScanSearch className="w-6 h-6" />
                          </div>
                        </div>

                        <div className="space-y-3">
                          <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                            <span className="flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 text-slate-600 text-xs">2</span>
                            Credit Card Reconciliation (Authorisation + Column D)
                          </div>
                          <FileUpload 
                            label="" 
                            file={file2} 
                            onFileSelect={setFile2} 
                          />
                        </div>
                      </div>

                      <div className="mt-10 flex justify-center">
                        <Button 
                          onClick={handleCompare}
                          disabled={!file1 || !file2}
                          isLoading={isProcessing}
                          className="w-full md:w-auto md:min-w-[240px] h-12 text-lg shadow-lg shadow-indigo-200"
                        >
                          Find Matches & Extract
                        </Button>
                      </div>

                      {error && (
                        <div className="mt-6 p-4 bg-red-50 text-red-700 rounded-lg text-sm text-center border border-red-100 max-w-2xl mx-auto">
                          {error}
                        </div>
                      )}
                    </div>
                  </div>
                </section>

                {/* Results Section */}
                <section className={results ? "animate-slide-up" : ""}>
                  {results && <ResultsTable data={results} />}
                </section>
              </div>
            ) : (
              <HistoryList history={history} onDelete={deleteFromHistory} />
            )}

          </div>
        </main>
      </div>

      {/* Notification Bubble */}
      <NotificationBubble 
        isOpen={showNotification} 
        onClose={() => setShowNotification(false)}
        message="No matching authcodes found between the two sheets."
      />
    </div>
  );
};

export default App;