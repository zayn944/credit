
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { 
  LayoutGrid, 
  Search, 
  X as XIcon, 
  History,
  Archive,
  List,
  Grid,
  CreditCard,
  Plane,
  Mail,
  FileText,
  Upload,
  Share2,
  Cloud,
  Wifi,
  WifiOff,
  Database,
  Eye,
  EyeOff,
  ExternalLink,
  ShieldCheck,
  RefreshCw,
  AlertTriangle,
  Terminal,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Trash2,
  RotateCcw,
  Loader2,
  AlertOctagon
} from 'lucide-react';
import { SavedReport, CloudConfig, DisputeRecord } from '../types';
import { ResultTable } from './ResultTable';
import { DisputeCard } from './DisputeCard';
import { exportHistoryToJson, getCloudConfig, saveCloudConfig, clearCloudConfig, testConnection, getSetupInstructions } from '../services/storageService';

interface HistorySidebarProps {
  isOpen: boolean;
  toggleSidebar: () => void;
  reports: SavedReport[];
  currentReportId: string | null;
  onLoad: (report: SavedReport) => void;
  onDelete: (id: string) => void;
  onRename: (id: string, newName: string) => void;
  onClearAll: () => void;
  canRestore?: boolean;
  onRestore?: () => void;
  onImport?: (file: File) => void;
}

export const HistorySidebar: React.FC<HistorySidebarProps> = ({
  isOpen,
  toggleSidebar,
  reports,
  onClearAll,
  onImport,
  canRestore,
  onRestore
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Cloud Config State
  const [showCloudConfig, setShowCloudConfig] = useState(false);
  const [cloudUrl, setCloudUrl] = useState('');
  const [cloudKey, setCloudKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [isCloudActive, setIsCloudActive] = useState(false);
  const [isSystemManaged, setIsSystemManaged] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [sqlCopied, setSqlCopied] = useState(false);
  
  // Delete Workflow State
  const [isClearing, setIsClearing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const confirmTimeoutRef = useRef<number | null>(null);

  const [isRestoring, setIsRestoring] = useState(false);
  
  // Detail Modal State
  const [selectedRecord, setSelectedRecord] = useState<DisputeRecord | null>(null);

  // Diagnostics
  const [connectionStatus, setConnectionStatus] = useState<'idle' | 'testing' | 'success' | 'error'>('idle');
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    const config = getCloudConfig();
    if (config && config.enabled) {
      setIsCloudActive(true);
      setCloudUrl(config.url);
      setCloudKey(config.key);
      if (config.isSystemConfig) {
        setIsSystemManaged(true);
      }
      // Auto-test on open
      if (isOpen) runConnectionTest();
    }
  }, [isOpen]);

  // Auto-expand guide on specific errors
  useEffect(() => {
    if (connectionStatus === 'error') {
      setShowGuide(true);
    }
  }, [connectionStatus]);

  // Reset confirm state if user doesn't click within 3 seconds
  useEffect(() => {
    if (confirmClear) {
      confirmTimeoutRef.current = window.setTimeout(() => {
        setConfirmClear(false);
      }, 3000);
    }
    return () => {
      if (confirmTimeoutRef.current) clearTimeout(confirmTimeoutRef.current);
    };
  }, [confirmClear]);

  const runConnectionTest = async () => {
    setConnectionStatus('testing');
    setStatusMessage('Pinging database...');
    const result = await testConnection();
    setConnectionStatus(result.success ? 'success' : 'error');
    setStatusMessage(result.message);
  };

  const handleCopySql = () => {
      navigator.clipboard.writeText(getSetupInstructions());
      setSqlCopied(true);
      setTimeout(() => setSqlCopied(false), 2000);
  };

  const handleSaveCloud = async () => {
    if (!cloudUrl || !cloudKey) {
      alert("Please enter both Supabase URL and Key");
      return;
    }
    
    const cleanUrl = cloudUrl.replace(/\/$/, "");

    const config: CloudConfig = {
      url: cleanUrl,
      key: cloudKey,
      tableName: 'disputes',
      enabled: true
    };
    saveCloudConfig(config);
    setIsCloudActive(true);
    
    // Test immediately
    setConnectionStatus('testing');
    const result = await testConnection();
    setConnectionStatus(result.success ? 'success' : 'error');
    setStatusMessage(result.message);

    if (result.success) {
      alert("Connected Successfully!");
      setShowCloudConfig(false);
    }
  };

  const handleDisconnectCloud = () => {
    if (isSystemManaged) {
      alert("This connection is managed by the organization administrator and cannot be disconnected.");
      return;
    }
    clearCloudConfig();
    setIsCloudActive(false);
    setShowCloudConfig(false);
    setCloudUrl('');
    setCloudKey('');
    setConnectionStatus('idle');
    alert("Disconnected. Switched to Local Storage.");
  };

  const handleClearAllClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }

    setConfirmClear(false);
    setIsClearing(true);
    try {
      await onClearAll();
    } catch (err) {
      console.error("Clear failed", err);
    } finally {
      setIsClearing(false);
    }
  };

  const handleRestoreClick = async (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (!onRestore) return;
      
      setIsRestoring(true);
      try {
        await onRestore();
      } finally {
        setIsRestoring(false);
      }
  };

  // 1. Flatten ALL anomalies
  const allMasterRecords = useMemo(() => {
    return reports.flatMap(report => 
      report.anomalies.map(record => ({
        ...record,
        importDate: new Date(report.timestamp).toLocaleDateString() + ' ' + new Date(report.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}),
        sourceReport: report.name,
        _baseFile: report.baseFileName,
        _newFile: report.newFileName,
        _ts: report.timestamp 
      }))
    ).sort((a, b) => (b._ts || 0) - (a._ts || 0));
  }, [reports]);

  // 2. Filter records
  const filteredRecords = useMemo(() => {
    if (!searchTerm.trim()) return allMasterRecords;
    const term = searchTerm.toLowerCase().trim();
    return allMasterRecords.filter(record => 
      record.caseReference.toLowerCase().includes(term) ||
      record.sourceReport.toLowerCase().includes(term) ||
      record.merchant.toLowerCase().includes(term)
    );
  }, [allMasterRecords, searchTerm]);

  const handleExport = () => {
    const jsonStr = exportHistoryToJson();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dispute_history_LOCAL_${new Date().toISOString().slice(0,10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0] && onImport) {
      onImport(e.target.files[0]);
    }
    if (e.target) e.target.value = '';
  };

  return (
    <>
      {/* 1. ALWAYS VISIBLE LEFT STRIP */}
      <div className="fixed top-0 left-0 h-full w-20 bg-white border-r border-gray-200 flex flex-col items-center py-6 z-50 shadow-sm overflow-y-auto scrollbar-none">
        <div className="mb-8 shrink-0">
          <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white shadow-indigo-200 shadow-lg">
            <LayoutGrid size={20} />
          </div>
        </div>

        <button 
          type="button"
          onClick={toggleSidebar}
          className={`
            w-12 h-12 rounded-xl flex items-center justify-center transition-all duration-200 mb-4 shrink-0
            ${isOpen 
              ? 'bg-indigo-100 text-indigo-700' 
              : 'text-gray-400 hover:bg-gray-100 hover:text-gray-600'
            }
          `}
          title="Open History Dashboard"
        >
          <History size={24} />
        </button>

        {/* CLOUD CONNECT BUTTON */}
        <div className="mt-auto flex flex-col gap-3 mb-6 items-center w-full px-2 shrink-0">
           <button 
             type="button"
             onClick={() => setShowCloudConfig(!showCloudConfig)}
             className={`
               w-10 h-10 flex items-center justify-center rounded-lg transition-colors border relative
               ${isCloudActive 
                 ? connectionStatus === 'error' ? 'text-red-500 bg-red-50 border-red-200' : 'text-emerald-600 bg-emerald-50 border-emerald-200 hover:bg-emerald-100' 
                 : 'text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 border-transparent hover:border-indigo-100'
               }
             `}
             title={isCloudActive ? "Cloud Sync Active" : "Connect to Cloud Database"}
           >
             {isCloudActive ? <Wifi size={18} /> : <Cloud size={18} />}
             {isCloudActive && connectionStatus === 'success' && <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-emerald-500 rounded-full border-2 border-white"></span>}
             {isCloudActive && connectionStatus === 'error' && <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-white"></span>}
           </button>

           <div className="w-full h-px bg-gray-100 my-1"></div>

           <button 
             type="button"
             onClick={handleExport}
             className="w-10 h-10 flex items-center justify-center rounded-lg text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors border border-transparent hover:border-indigo-100"
             title="Backup Local History"
           >
             <Share2 size={18} />
           </button>
           <button 
             type="button"
             onClick={handleImportClick}
             className="w-10 h-10 flex items-center justify-center rounded-lg text-gray-500 hover:text-emerald-600 hover:bg-emerald-50 transition-colors border border-transparent hover:border-emerald-100"
             title="Import Local Backup"
           >
             <Upload size={18} />
           </button>
           <input ref={fileInputRef} type="file" accept=".json" className="hidden" onChange={handleFileChange} />

           {/* DESTRUCTIVE ACTIONS */}
           <div className="w-full h-px bg-gray-100 my-1"></div>

           {canRestore && onRestore && (
             <button
               type="button"
               onClick={handleRestoreClick}
               disabled={isRestoring}
               className={`
                 w-10 h-10 flex items-center justify-center rounded-lg transition-all border
                 ${isRestoring ? 'opacity-50 cursor-wait' : ''}
                 text-emerald-500 hover:bg-emerald-50 hover:text-emerald-600 border-transparent hover:border-emerald-100
               `}
               title="Restore Previous Backup"
             >
               {isRestoring ? <Loader2 size={18} className="animate-spin" /> : <RotateCcw size={18} />}
             </button>
           )}

           <button 
             type="button"
             onClick={handleClearAllClick}
             disabled={isClearing}
             className={`
                w-10 h-10 flex items-center justify-center rounded-lg transition-all border
                ${confirmClear 
                  ? 'bg-red-500 text-white border-red-600 hover:bg-red-600 shadow-md scale-110' 
                  : 'text-gray-400 hover:text-red-600 hover:bg-red-50 border-transparent hover:border-red-100'
                }
                ${isClearing ? 'opacity-50 cursor-wait' : ''}
             `}
             title={confirmClear ? "Click again to CONFIRM delete" : "Clear All History"}
           >
             {isClearing ? (
                <Loader2 size={18} className="animate-spin" />
             ) : confirmClear ? (
                <AlertOctagon size={18} className="animate-pulse" />
             ) : (
                <Trash2 size={18} />
             )}
           </button>
        </div>
      </div>

      {/* 2. CLOUD CONFIG MODAL */}
      {showCloudConfig && (
        <div className="fixed bottom-24 left-24 w-[28rem] bg-white shadow-2xl border border-gray-200 rounded-2xl p-6 z-[60] animate-fade-in-up origin-bottom-left max-h-[80vh] overflow-y-auto">
          {/* ... existing modal content ... */}
          <div className="flex justify-between items-start mb-4">
             <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
               <Database size={18} className="text-indigo-600" />
               Cloud Database Setup
             </h3>
             <button onClick={() => setShowCloudConfig(false)} className="text-gray-400 hover:text-gray-600"><XIcon size={18}/></button>
          </div>
          
          <div className="space-y-5">
            {isSystemManaged ? (
              <div className="bg-emerald-50 border border-emerald-100 p-4 rounded-xl flex items-center gap-3">
                <div className="bg-emerald-100 p-2 rounded-full text-emerald-600 shrink-0">
                  <ShieldCheck size={20} />
                </div>
                <div>
                  <h4 className="font-bold text-emerald-800 text-sm">Organization Managed</h4>
                  <p className="text-xs text-emerald-600 mt-1">
                    Environment variables detected. Using shared configuration.
                  </p>
                </div>
              </div>
            ) : (
              <>
                 <div className="border border-indigo-100 bg-indigo-50/50 rounded-xl overflow-hidden">
                    <button
                        onClick={() => setShowGuide(!showGuide)}
                        className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-indigo-700 hover:bg-indigo-50 transition-colors"
                    >
                        <div className="flex items-center gap-2">
                            <HelpCircle size={14} />
                            First time? View Setup Guide
                        </div>
                        {showGuide ? <ChevronUp size={14}/> : <ChevronDown size={14}/>}
                    </button>
                    
                    {showGuide && (
                        <div className="px-4 pb-4 text-xs text-slate-600 space-y-3 bg-white border-t border-indigo-100 pt-3">
                            <div>
                                <span className="font-bold block text-slate-800 mb-1">Step 1: Create Project</span>
                                Go to <a href="https://supabase.com" target="_blank" className="text-indigo-600 underline">supabase.com</a> and create a free project.
                            </div>
                            <div>
                                <span className="font-bold block text-slate-800 mb-1">Step 2: Get Credentials</span>
                                In your project dashboard, go to <b>Project Settings (Cog icon) → API</b>.
                                <br/>Copy the <b>URL</b> and <b>anon / public</b> key below.
                            </div>
                            <div>
                                <span className="font-bold block text-slate-800 mb-1">Step 3: Create Table</span>
                                Go to the <b>SQL Editor</b> in the left sidebar, click <b>New Query</b>, paste this code, and click <b>Run</b>:
                                <div className="mt-2 bg-slate-900 rounded-lg p-3 relative group">
                                    <button 
                                      onClick={handleCopySql}
                                      className="absolute right-2 top-2 p-1.5 bg-white/10 hover:bg-white/20 rounded text-emerald-400 transition-colors"
                                      title="Copy Code"
                                    >
                                       {sqlCopied ? <Check size={14} /> : <Copy size={14}/>}
                                    </button>
                                    <div className="max-h-48 overflow-y-auto custom-scrollbar">
                                      <pre className="text-[10px] text-emerald-400 font-mono overflow-x-auto whitespace-pre-wrap leading-relaxed select-all">
                                          {getSetupInstructions()}
                                      </pre>
                                    </div>
                                </div>
                            </div>
                            <div className="bg-amber-50 text-amber-700 p-2 rounded text-[10px] border border-amber-100">
                                <strong>Tip:</strong> If you get a connection error, verify you have run the SQL code above in Supabase.
                            </div>
                        </div>
                    )}
                 </div>

                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Project URL</label>
                  <input 
                    type="text" 
                    placeholder="https://xyz.supabase.co"
                    value={cloudUrl}
                    onChange={e => setCloudUrl(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-shadow"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase mb-1">API Key (anon/public)</label>
                  <div className="relative">
                    <input 
                      type={showKey ? "text" : "password"}
                      placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI..."
                      value={cloudKey}
                      onChange={e => setCloudKey(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none pr-10 transition-shadow"
                    />
                    <button 
                      onClick={() => setShowKey(!showKey)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    >
                      {showKey ? <EyeOff size={14}/> : <Eye size={14}/>}
                    </button>
                  </div>
                </div>

                <div className="flex gap-2">
                   <button 
                    onClick={handleSaveCloud}
                    className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-semibold hover:bg-indigo-700 transition-colors shadow-lg shadow-indigo-200 flex items-center justify-center gap-2"
                  >
                    <Wifi size={16} /> Connect
                  </button>
                </div>
              </>
            )}

            {isCloudActive && (
               <div className={`p-4 rounded-xl border ${connectionStatus === 'success' ? 'bg-emerald-50 border-emerald-100' : connectionStatus === 'error' ? 'bg-red-50 border-red-100' : 'bg-gray-50 border-gray-100'}`}>
                  <div className="flex items-center justify-between mb-2">
                     <h4 className="font-bold text-xs uppercase text-gray-500">Diagnostic Status</h4>
                     <button onClick={runConnectionTest} disabled={connectionStatus === 'testing'} className="text-indigo-600 hover:text-indigo-800 disabled:opacity-50">
                        <RefreshCw size={14} className={connectionStatus === 'testing' ? 'animate-spin' : ''} />
                     </button>
                  </div>
                  <p className={`text-sm font-medium ${connectionStatus === 'success' ? 'text-emerald-700' : connectionStatus === 'error' ? 'text-red-700' : 'text-gray-600'}`}>
                    {connectionStatus === 'idle' ? 'Not tested yet' : statusMessage}
                  </p>
                  
                  {connectionStatus === 'error' && statusMessage.includes('Table') && (
                      <div className="mt-2 text-xs text-red-600 bg-red-50 p-2 rounded">
                         <strong>Missing Table:</strong> Please expand the Setup Guide above and copy the SQL using the copy button.
                      </div>
                  )}
                  {connectionStatus === 'error' && statusMessage.includes('already exists') && (
                      <div className="mt-2 text-xs text-emerald-700 bg-emerald-50 p-2 rounded border border-emerald-100">
                         <strong>Good News!</strong> 'Already exists' means your table is ready. You can ignore this error.
                      </div>
                  )}
               </div>
            )}
            
            {isCloudActive && !isSystemManaged && (
               <button 
                 onClick={handleDisconnectCloud}
                 className="w-full py-2 bg-white border border-red-200 text-red-600 rounded-lg text-sm hover:bg-red-50 transition-colors"
               >
                 Disconnect
               </button>
            )}
          </div>
        </div>
      )}

      {/* 3. FULL SCREEN DASHBOARD OVERLAY */}
      {isOpen && (
        <div className="fixed inset-0 left-20 z-40 bg-slate-50 animate-fade-in overflow-hidden flex flex-col">
          
          {/* Header */}
          <div className="h-16 bg-white border-b border-gray-200 px-6 flex items-center justify-between shrink-0 sticky top-0 z-50 shadow-sm">
            <div className="flex items-center gap-4">
              <div className="bg-indigo-100 p-2 rounded-lg text-indigo-600">
                <Archive size={20} />
              </div>
              <div>
                <h1 className="text-xl font-bold text-gray-900">History Archive</h1>
                <p className="text-gray-500 text-xs">
                  {filteredRecords.length} records • {isSystemManaged ? 'Organization Database' : isCloudActive ? 'Synced with Cloud' : 'Local Storage Only'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className={`flex items-center gap-2 mr-4 px-3 py-1.5 rounded-full border text-xs font-medium ${isCloudActive ? connectionStatus === 'error' ? 'bg-red-50 text-red-600 border-red-100' : 'bg-emerald-50 text-emerald-700 border-emerald-100' : 'bg-gray-100 text-gray-600 border-gray-200'}`}>
                {isCloudActive ? <Wifi size={12} /> : <WifiOff size={12} />}
                <span>{isCloudActive ? 'Live Sync Active' : 'Offline / Local'}</span>
              </div>

              <div className="flex items-center bg-gray-100 rounded-lg p-1 mr-4">
                <button onClick={() => setViewMode('grid')} className={`p-1.5 rounded-md transition-all ${viewMode === 'grid' ? 'bg-white shadow text-indigo-600' : 'text-gray-400 hover:text-gray-600'}`}>
                  <Grid size={16} />
                </button>
                <button onClick={() => setViewMode('table')} className={`p-1.5 rounded-md transition-all ${viewMode === 'table' ? 'bg-white shadow text-indigo-600' : 'text-gray-400 hover:text-gray-600'}`}>
                  <List size={16} />
                </button>
              </div>

              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                <input 
                  type="text" 
                  placeholder="Search case ref..." 
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 pr-8 py-1.5 w-64 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                />
                {searchTerm && (
                  <button onClick={() => setSearchTerm('')} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:bg-gray-100 rounded-full">
                    <XIcon size={12} />
                  </button>
                )}
              </div>
              
              <button onClick={toggleSidebar} className="bg-gray-100 hover:bg-gray-200 p-2 rounded-lg text-gray-600 transition-colors">
                <XIcon size={18} />
              </button>
            </div>
          </div>

          {/* CONTENT */}
          <div className="flex-1 overflow-hidden flex flex-col bg-slate-50">
             {filteredRecords.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-gray-400">
                  <Database size={64} className="mb-4 stroke-1 opacity-60 text-indigo-200" />
                  <p className="text-xl font-medium mb-2">No Records Found</p>
                  <p className="text-sm text-gray-400 max-w-sm text-center mb-6">
                    {isCloudActive 
                      ? "Connected to cloud, but no disputes found. Run an analysis to populate the database." 
                      : "Local storage is empty. Upload files to analyze or connect to Cloud Sync to see team history."}
                  </p>
                  {!isCloudActive && (
                    <button 
                      onClick={() => setShowCloudConfig(true)}
                      className="flex items-center gap-2 px-6 py-3 bg-white border border-indigo-200 text-indigo-600 rounded-xl shadow-sm hover:border-indigo-400 transition-all"
                    >
                      <Cloud size={20} />
                      Setup Cloud Sync
                    </button>
                  )}
                  {isCloudActive && connectionStatus === 'error' && (
                     <div className="bg-red-50 text-red-600 p-4 rounded-xl border border-red-100 flex items-center gap-3">
                        <AlertTriangle size={20} />
                        <div>
                           <p className="font-bold">Connection Failed</p>
                           <p className="text-xs">{statusMessage}</p>
                           <button onClick={() => setShowCloudConfig(true)} className="text-xs underline mt-1 font-bold">Check Settings</button>
                        </div>
                     </div>
                  )}
                </div>
             ) : (
               <div className="flex-1 overflow-auto p-6">
                  {viewMode === 'table' ? (
                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden min-w-[1000px]">
                        <div className="px-6 py-3 border-b border-gray-200 bg-gray-50 flex items-center justify-between sticky top-0 z-20">
                            <h3 className="font-bold text-gray-700 flex items-center gap-2 text-sm">
                              <History size={16} className="text-indigo-500"/>
                              Master Data Table
                            </h3>
                            <span className="text-xs text-gray-500 bg-white border border-gray-200 px-2 py-1 rounded">
                              {filteredRecords.length} rows
                            </span>
                        </div>
                        <ResultTable data={filteredRecords} onCaseRefClick={setSelectedRecord} />
                    </div>
                  ) : (
                    // GRID VIEW
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-6 pb-10">
                      {filteredRecords.map((record, idx) => (
                        <DisputeCard 
                           key={`${record.caseReference}-${idx}`}
                           record={record}
                           isCloudActive={isCloudActive}
                        />
                      ))}
                    </div>
                  )}
               </div>
             )}
          </div>
          
          {/* Card Preview Modal */}
          {selectedRecord && (
            <div 
              className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in" 
              onClick={() => setSelectedRecord(null)}
            >
              <div 
                className="w-full max-w-md animate-scale-up" 
                onClick={e => e.stopPropagation()}
              >
                <div className="flex justify-end mb-2">
                   <button 
                     onClick={() => setSelectedRecord(null)} 
                     className="bg-white/10 hover:bg-white/20 text-white p-2 rounded-full transition-colors"
                   >
                      <XIcon size={20} />
                   </button>
                </div>
                <DisputeCard 
                   record={selectedRecord} 
                   isCloudActive={isCloudActive} 
                   className="shadow-2xl ring-4 ring-white/20" 
                />
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
};
