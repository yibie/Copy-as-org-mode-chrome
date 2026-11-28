
import JSZip from 'jszip';
import { orgFilename } from '../org-filename';

interface IImageInfo {
    filename: string;
    base64: string; 
}

interface ISaveData {
    title: string;
    filename?: string;
    content: string;
    images: IImageInfo[];
}

// Remember the last chosen folder. FileSystemDirectoryHandle survives structured
// clone, so it can live in IndexedDB (chrome.storage cannot hold it).
const DB_NAME = 'caom-save-folder';
const DB_STORE = 'handles';
const LAST_DIR_KEY = 'lastDir';

function openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(DB_STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function loadLastDir(): Promise<any> {
    try {
        const db = await openDb();
        return await new Promise((resolve, reject) => {
            const req = db.transaction(DB_STORE).objectStore(DB_STORE).get(LAST_DIR_KEY);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    } catch (e) {
        console.warn('Failed to load last folder', e);
        return undefined;
    }
}

async function saveLastDir(handle: any): Promise<void> {
    try {
        const db = await openDb();
        await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(DB_STORE, 'readwrite');
            tx.objectStore(DB_STORE).put(handle, LAST_DIR_KEY);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    } catch (e) {
        console.warn('Failed to remember folder', e);
    }
}

async function pickDirectory(): Promise<any> {
    const lastDir = await loadLastDir();
    const options = { id: 'caom-save', mode: 'readwrite' };
    if (lastDir) {
        try {
            // @ts-ignore
            return await window.showDirectoryPicker({ ...options, startIn: lastDir });
        } catch (err: any) {
            if (err.name === 'AbortError') throw err;
            // Stale handle (folder moved or deleted): retry without it.
            console.warn('Last folder unusable, picking without it', err);
        }
    }
    // @ts-ignore
    return await window.showDirectoryPicker(options);
}

const statusEl = document.getElementById('status') as HTMLElement;
const saveBtn = document.getElementById('saveBtn') as HTMLButtonElement;
const chooseBtn = document.getElementById('chooseBtn') as HTMLButtonElement;

const hasFsApi = typeof (window as any).showDirectoryPicker === 'function';

async function fileExists(dir: any, name: string): Promise<boolean> {
    try {
        await dir.getFileHandle(name);
        return true;
    } catch (err: any) {
        if (err.name === 'NotFoundError') return false;
        if (err.name === 'TypeMismatchError') return true; // a folder has that name
        throw err;
    }
}

async function writeToFolder(dir: any, filename: string, data: ISaveData): Promise<void> {
    const fileHandle = await dir.getFileHandle(filename, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(data.content);
    await writable.close();

    if (data.images.length > 0) {
        const imgDirHandle = await dir.getDirectoryHandle('images', { create: true });
        for (const img of data.images) {
            try {
                const imgFileHandle = await imgDirHandle.getFileHandle(img.filename, { create: true });
                const imgWritable = await imgFileHandle.createWritable();
                const response = await fetch(img.base64);
                const blob = await response.blob();
                await imgWritable.write(blob);
                await imgWritable.close();
            } catch (e) {
                console.error('Failed to save image', img.filename, e);
            }
        }
    }
}

// Save As dialog, as before this page handled plain Save. The blob URL is not
// revoked: the download may still be reading it when this returns.
async function triggerDownload(blob: Blob, name: string): Promise<void> {
    const url = URL.createObjectURL(blob);
    await chrome.downloads.download({ url, filename: name, saveAs: true });
}

// No File System Access: plain .org without images, ZIP with them.
async function downloadFallback(filename: string, data: ISaveData): Promise<void> {
    if (data.images.length === 0) {
        await triggerDownload(new Blob([data.content], { type: 'text/plain;charset=utf-8' }), filename);
        return;
    }
    showStatus('Creating ZIP file...', 'normal');
    const zip = new JSZip();
    zip.file(filename, data.content);
    const imgFolder = zip.folder("images");
    for (const img of data.images) {
        // Extract base64 data (remove data:image/png;base64, prefix)
        const base64Data = img.base64.split(',')[1];
        if (imgFolder) {
            imgFolder.file(img.filename, base64Data, {base64: true});
        }
    }
    showStatus('Generating ZIP...', 'normal');
    const content = await zip.generateAsync({type:"blob"});
    await triggerDownload(content, filename.replace(/\.org$/, '.zip'));
}

function setButton(btn: HTMLButtonElement, label: string, onclick: () => Promise<void>): void {
    btn.textContent = label;
    btn.hidden = false;
    btn.disabled = false;
    btn.onclick = async () => {
        saveBtn.disabled = true;
        chooseBtn.disabled = true;
        try {
            await onclick();
        } catch (err: any) {
            console.error(err);
            if (err.name === 'AbortError' || err.name === 'NotAllowedError') {
                showStatus('Cancelled by user.', 'normal');
            } else {
                showStatus('Error: ' + err.message, 'error');
            }
        } finally {
            saveBtn.disabled = false;
            chooseBtn.disabled = false;
        }
    };
}

async function main() {
    const urlParams = new URLSearchParams(window.location.search);
    const dataId = urlParams.get('id');

    saveBtn.hidden = true;
    chooseBtn.hidden = true;

    if (!dataId) {
        showStatus('Error: No data ID provided.', 'error');
        return;
    }

    // Fetch data from storage
    const result = await chrome.storage.local.get(dataId);
    const data = result[dataId] as ISaveData;

    if (!data) {
        showStatus('Error: Data not found or expired.', 'error');
        return;
    }

    const filename = data.filename || orgFilename(data.title);
    const imageNote = data.images.length > 0 ? ` (${data.images.length} images)` : '';

    const finish = (msg: string) => {
        saveBtn.hidden = true;
        chooseBtn.hidden = true;
        showStatus(msg, 'success');
        chrome.storage.local.remove(dataId);
        setTimeout(() => window.close(), 1500);
    };

    // Write into dir, remembering it as the default folder. Never replaces an
    // existing file unless the user asked to.
    const saveTo = async (dir: any, overwrite: boolean) => {
        if (!overwrite && await fileExists(dir, filename)) {
            showStatus(`"${filename}" already exists in "${dir.name}".`, 'error');
            setButton(saveBtn, `Overwrite "${filename}"`, () => saveTo(dir, true));
            return;
        }
        showStatus('Writing files...', 'normal');
        await saveLastDir(dir);
        await writeToFolder(dir, filename, data);
        finish(`Saved "${filename}" to "${dir.name}".`);
    };

    if (!hasFsApi) {
        showStatus(`Saving "${filename}"${imageNote}. This browser cannot write to folders; using Save As.`, 'normal');
        const download = async () => {
            await downloadFallback(filename, data);
            finish('Saved. You can close this tab.');
        };
        setButton(saveBtn, 'Save As…', download);
        // chrome.downloads needs no user gesture, so open the dialog right away.
        download().catch(err => showStatus('Error: ' + err.message, 'error'));
        return;
    }

    setButton(chooseBtn, 'Choose Another Folder…', async () => {
        let dir;
        try {
            dir = await pickDirectory();
        } catch (err: any) {
            if (err.name === 'AbortError') throw err;
            console.warn("Folder picker failed, falling back to download", err);
            showStatus('Folder access failed. Downloading instead...', 'normal');
            await downloadFallback(filename, data);
            finish('Saved. You can close this tab.');
            return;
        }
        await saveTo(dir, false);
    });

    const defaultDir = await loadLastDir();
    if (!defaultDir) {
        chooseBtn.textContent = 'Select Folder & Save';
        showStatus(`Ready to save "${filename}"${imageNote}. Pick a folder; it becomes the default.`, 'normal');
        return;
    }

    let permission = 'prompt';
    try {
        permission = await defaultDir.queryPermission({ mode: 'readwrite' });
    } catch (e) {
        console.warn('queryPermission failed', e);
    }

    // Requesting permission needs a click; write unattended only when it is
    // already granted.
    setButton(saveBtn, `Save to "${defaultDir.name}"`, async () => {
        if (await defaultDir.requestPermission({ mode: 'readwrite' }) !== 'granted') {
            showStatus('Permission denied. Choose another folder or try again.', 'error');
            return;
        }
        await saveTo(defaultDir, false);
    });

    if (permission === 'granted') {
        saveBtn.disabled = true;
        chooseBtn.disabled = true;
        try {
            await saveTo(defaultDir, false);
        } catch (err: any) {
            console.error(err);
            showStatus('Error: ' + err.message + ' Choose another folder or try again.', 'error');
        } finally {
            saveBtn.disabled = false;
            chooseBtn.disabled = false;
        }
    } else {
        showStatus(`Ready to save "${filename}"${imageNote} to "${defaultDir.name}".`, 'normal');
    }
}

function showStatus(msg: string, type: 'error' | 'success' | 'normal') {
    statusEl.textContent = msg;
    statusEl.className = type;
}

main();
