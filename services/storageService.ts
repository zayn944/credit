
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { SavedReport, DisputeRecord, CloudConfig } from '../types';

const STORAGE_KEY = 'dispute_delta_history_v1';
const BACKUP_KEY = 'dispute_delta_history_backup_v1';
const CLOUD_CONFIG_KEY = 'dispute_delta_cloud_config';

// Safety declaration
declare const process: any;

// Helper to generate ID
const generateId = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
};

// --- CLIENT MANAGEMENT ---

let supabaseInstance: SupabaseClient | null = null;
let currentConfigStr = '';

const getEnv = (key: string) => {
  try {
    // @ts-ignore
    if (typeof import.meta !== 'undefined' && import.meta.env) return import.meta.env[key];
  } catch(e) {}
  try {
    if (typeof process !== 'undefined' && process.env) return process.env[key];
  } catch(e) {}
  return '';
};

const getSystemConfig = (): CloudConfig | null => {
  const url = getEnv('VITE_SUPABASE_URL');
  const key = getEnv('VITE_SUPABASE_KEY');

  if (url && key) {
    return {
      url,
      key,
      tableName: 'disputes',
      enabled: true,
      isSystemConfig: true
    };
  }
  return null;
};

export const getCloudConfig = (): CloudConfig | null => {
  const systemConfig = getSystemConfig();
  if (systemConfig) return systemConfig;

  try {
    const raw = localStorage.getItem(CLOUD_CONFIG_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
};

const getSupabaseClient = (): SupabaseClient | null => {
  const config = getCloudConfig();
  if (!config || !config.enabled) return null;

  const configStr = `${config.url}|${config.key}`;
  if (!supabaseInstance || currentConfigStr !== configStr) {
    try {
      supabaseInstance = createClient(config.url, config.key, {
        auth: { persistSession: false } // We don't need auth session persistence for anon key
      });
      currentConfigStr = configStr;
    } catch (e) {
      console.error("Failed to initialize Supabase client", e);
      return null;
    }
  }
  return supabaseInstance;
};

// --- DIAGNOSTICS ---

export const testConnection = async (): Promise<{ success: boolean; message: string }> => {
  const client = getSupabaseClient();
  const config = getCloudConfig();

  if (!client || !config) return { success: false, message: "Client not configured" };

  try {
    // Try to select 1 row just to check connection and permissions
    const { data, error } = await client
      .from(config.tableName)
      .select('count', { count: 'exact', head: true });

    if (error) {
      if (error.code === '42P01') {
        return { success: false, message: `Table '${config.tableName}' does not exist.` };
      }
      return { success: false, message: error.message };
    }

    return { success: true, message: "Connected successfully" };
  } catch (e: any) {
    return { success: false, message: e.message || "Network Error" };
  }
};

export const getSetupInstructions = () => {
  return `
-- Copy ALL lines below and paste into SQL Editor:

-- 1. Create table (if missing)
create table if not exists disputes (
  id text primary key,
  doc jsonb not null,
  created_at bigint
);

-- 2. Enable Security
alter table disputes enable row level security;

-- 3. Cleanup ALL possible old policies (Prevents "already exists" errors)
drop policy if exists "Public Access" on disputes;
drop policy if exists "Universal Access" on disputes;
drop policy if exists "Enable read access for all users" on disputes;
drop policy if exists "Enable insert access for all users" on disputes;
drop policy if exists "Enable update access for all users" on disputes;
drop policy if exists "Enable delete access for all users" on disputes;

-- 4. Create new Universal Access Policy
create policy "Universal Access"
on disputes for all
using (true)
with check (true);
  `;
};

// --- CORE DATA OPERATIONS ---

export const saveCloudConfig = (config: CloudConfig) => {
  localStorage.setItem(CLOUD_CONFIG_KEY, JSON.stringify(config));
  supabaseInstance = null; // Force recreate
  window.dispatchEvent(new Event('storage'));
};

export const clearCloudConfig = () => {
  localStorage.removeItem(CLOUD_CONFIG_KEY);
  supabaseInstance = null;
  window.dispatchEvent(new Event('storage'));
};

export const saveReport = async (
  name: string,
  baseFileName: string,
  newFileName: string,
  anomalies: DisputeRecord[],
  aiAnalysis: string | null
): Promise<SavedReport | null> => {
  
  // Calculate basic stats
  const totalValue = anomalies.reduce((acc, curr) => {
    const val = Number(String(curr.transactionAmount).replace(/[^0-9.-]+/g, ""));
    return acc + (isNaN(val) ? 0 : val);
  }, 0);

  // SANITIZATION
  const cleanAnomalies = anomalies.map(record => ({
    cycle: String(record.cycle || ''),
    merchant: String(record.merchant || ''),
    dueDate: String(record.dueDate || ''),
    caseReference: String(record.caseReference || ''),
    reasonCode: String(record.reasonCode || ''),
    reasonCategory: String(record.reasonCategory || ''),
    transactionDate: String(record.transactionDate || ''),
    transactionAmount: record.transactionAmount,
    datePost: String(record.datePost || ''),
    disputeAmount: record.disputeAmount,
    cardLast4: String(record.cardLast4 || ''),
    opayoMatch: record.opayoMatch || 'N/A',
    opayoReference: String(record.opayoReference || ''),
    bookingAddress: String(record.bookingAddress || ''),
    transAddress: String(record.transAddress || ''),
    penairMatch: record.penairMatch || 'N/A',
    folderNumber: String(record.folderNumber || ''),
    travelDate: String(record.travelDate || ''),
    origin: String(record.origin || ''),
    destination: String(record.destination || ''),
    airlineCode: String(record.airlineCode || ''),
    invoiceDate: String(record.invoiceDate || ''),
    returnDate: String(record.returnDate || ''),
    emailId: String(record.emailId || '')
  }));

  const newReport: SavedReport = {
    id: generateId(),
    timestamp: Date.now(),
    name: name || `Analysis ${new Date().toLocaleDateString()}`,
    baseFileName,
    newFileName,
    anomalies: cleanAnomalies,
    aiAnalysis: null, 
    summaryStats: {
      count: cleanAnomalies.length,
      totalValue
    }
  };

  const client = getSupabaseClient();
  const config = getCloudConfig();

  // CLOUD SAVE
  if (client && config) {
    try {
      const { error } = await client
        .from(config.tableName)
        .upsert({
          id: newReport.id,
          doc: newReport,
          created_at: newReport.timestamp
        });

      if (error) {
        console.error("Supabase Save Error:", error);
        throw error;
      }
      return newReport;
    } catch (e) {
      console.error("Cloud save failed, falling back to local", e);
      // Fallback allowed
    }
  }

  // LOCAL SAVE
  let existing = getSavedLocalReports();
  let currentList = [newReport, ...existing];
  
  const MAX_ITEMS = 50;
  if (currentList.length > MAX_ITEMS) {
    currentList = currentList.slice(0, MAX_ITEMS);
  }

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(currentList));
    return newReport;
  } catch (e) {
    console.warn("Local storage full", e);
    return null;
  }
};

const getSavedLocalReports = (): SavedReport[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch (e) {
    return [];
  }
};

export const getSavedReports = async (): Promise<SavedReport[]> => {
  const client = getSupabaseClient();
  const config = getCloudConfig();
  
  if (client && config) {
    try {
      const { data, error } = await client
        .from(config.tableName)
        .select('doc')
        .order('created_at', { ascending: false });
      
      if (error) {
        console.warn("Cloud fetch error:", error.message);
        throw error;
      }

      if (data) {
        return data.map((r: any) => r.doc);
      }
    } catch (e) {
      // Quiet fail to local
    }
  }

  return getSavedLocalReports();
};

export const deleteReport = async (id: string): Promise<SavedReport[]> => {
  const client = getSupabaseClient();
  const config = getCloudConfig();

  if (client && config) {
    try {
      await client
        .from(config.tableName)
        .delete()
        .eq('id', id);
      
      return getSavedReports();
    } catch (e) {
      console.error("Cloud delete failed", e);
    }
  }

  const reports = getSavedLocalReports();
  const updated = reports.filter(r => r.id !== id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return updated;
};

export const renameReport = async (id: string, newName: string): Promise<SavedReport[]> => {
  const reports = await getSavedReports(); 
  const report = reports.find(r => r.id === id);
  
  if (report) {
    report.name = newName;
    const client = getSupabaseClient();
    const config = getCloudConfig();

    if (client && config) {
       await client
         .from(config.tableName)
         .update({ doc: report })
         .eq('id', id);
       
       return getSavedReports();
    } else {
       const localReports = getSavedLocalReports();
       const updated = localReports.map(r => r.id === id ? { ...r, name: newName } : r);
       localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
       return updated;
    }
  }
  return reports;
};

export const clearAllReports = async (): Promise<SavedReport[]> => {
  const config = getCloudConfig();
  const client = getSupabaseClient();
  
  // 1. BACKUP PHASE
  let reportsToBackup: SavedReport[] = [];
  
  if (client && config && config.enabled) {
      try {
        const { data } = await client.from(config.tableName).select('doc');
        if (data) reportsToBackup = data.map((r: any) => r.doc);
      } catch (e) {
        console.warn("Backup fetch from cloud failed", e);
      }
  } else {
      reportsToBackup = getSavedLocalReports();
  }
  
  // Save backup to local storage synchronously before deleting anything
  if (reportsToBackup.length > 0) {
      localStorage.setItem(BACKUP_KEY, JSON.stringify(reportsToBackup));
  }

  // 2. DELETE PHASE
  
  // Always clear local storage first to ensure immediate UI feedback for hybrid states
  localStorage.removeItem(STORAGE_KEY);

  if (client && config && config.enabled) {
     try {
       // Delete all records. neq '_____' catches all IDs
       const { error } = await client
         .from(config.tableName)
         .delete()
         .neq('id', '_____'); 
       
       if (error) throw error;
     } catch (e) {
       console.error("Failed to clear cloud database", e);
       alert("Local history cleared, but Cloud delete failed. Check console.");
       // We don't throw here to allow UI to partially clear
     }
  }

  return [];
};

export const restoreBackup = async (): Promise<SavedReport[]> => {
  const backupRaw = localStorage.getItem(BACKUP_KEY);
  if (!backupRaw) return [];
  
  const reports: SavedReport[] = JSON.parse(backupRaw);
  if (reports.length === 0) return [];

  const config = getCloudConfig();
  const client = getSupabaseClient();

  if (client && config && config.enabled) {
      // Restore to Cloud
      try {
          // Prepare rows for bulk upsert
          const rows = reports.map(r => ({
              id: r.id,
              doc: r,
              created_at: r.timestamp
          }));
          
          const { error } = await client.from(config.tableName).upsert(rows);
          if (error) throw error;
          
          return reports;
      } catch (e) {
          console.error("Cloud restore failed", e);
          alert("Failed to restore to cloud database. Restoring locally instead.");
          localStorage.setItem(STORAGE_KEY, backupRaw);
          return reports;
      }
  } else {
      // Restore Local
      localStorage.setItem(STORAGE_KEY, backupRaw);
      return reports;
  }
};

export const checkBackupExists = (): boolean => {
  return !!localStorage.getItem(BACKUP_KEY);
};

export const exportHistoryToJson = (): string => {
  const data = getSavedLocalReports();
  return JSON.stringify(data, null, 2);
};

export const mergeExternalHistory = (jsonStr: string): SavedReport[] => {
  try {
    const imported: SavedReport[] = JSON.parse(jsonStr);
    if (!Array.isArray(imported)) throw new Error("Invalid format");

    const current = getSavedLocalReports();
    const currentIds = new Set(current.map(r => r.id));
    
    const merged = [...current];
    imported.forEach(report => {
      if (report.id && report.anomalies && !currentIds.has(report.id)) {
        merged.push(report);
      }
    });
    merged.sort((a, b) => b.timestamp - a.timestamp);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    return merged;
  } catch (e) {
    throw e;
  }
};
