export interface StoredInvoiceFile {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  blob: Blob;
  savedAt: string;
}

const DB_NAME = 'cely_invoice_files_v1';
const STORE_NAME = 'files';

function openFileDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('El almacenamiento local de archivos no está disponible en este navegador.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('No se pudo abrir el repositorio local de facturas.'));
  });
}

export async function saveInvoiceFileBlob(id: string, file: File): Promise<void> {
  const db = await openFileDb();
  const record: StoredInvoiceFile = {
    id,
    fileName: file.name,
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    blob: file,
    savedAt: new Date().toISOString(),
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('No se pudo guardar el archivo localmente.'));
  });
  db.close();
}

export async function getInvoiceFileBlob(id: string): Promise<StoredInvoiceFile | null> {
  try {
    const db = await openFileDb();
    const result = await new Promise<StoredInvoiceFile | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as StoredInvoiceFile | undefined) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function listStoredInvoiceFileIds(): Promise<Set<string>> {
  try {
    const db = await openFileDb();
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAllKeys();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return new Set(keys.map((k) => String(k)));
  } catch {
    return new Set();
  }
}

export async function deleteInvoiceFileBlob(id: string): Promise<void> {
  try {
    const db = await openFileDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore local cleanup failures
  }
}
