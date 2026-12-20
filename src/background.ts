/*!
 * This file is derived from copy-selection-as-markdown by 0x6b
 * https://github.com/0x6b/copy-selection-as-markdown
 *
 * MIT License
 *
 * Copyright (c) 2021 ono ono (kuanyui)
 * Copyright (c) 2017-2019 0x6b
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of
 * this software and associated documentation files (the "Software"), to deal in
 * the Software without restriction, including without limitation the rights to
 * use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
 * the Software, and to permit persons to whom the Software is furnished to do so,
 * subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
 * FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
 * COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
 * IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
 * CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */

import { MyMsg, PAGE_ACTIONS, SavedPage, isPageAction, isScriptableUrl, msgManager, page_action_t } from "./common";
import { exceptionSafeDecodeURI } from "./html2org/utilities";
import { CopyAsOrgModeOptions, objectAssignPerfectly, storageManager } from "./options";
import { Readability } from '@mozilla/readability';
import TurndownService from "./html2org/turndown";
import { html2org } from './html2org';
import { cleanMetaText, orgFilename } from './org-filename'
import { titleAndUrl } from './title-and-url'


/** This can be modify */
const STORAGE: CopyAsOrgModeOptions = storageManager.getDefaultData()

// Storage
console.log('[background] first time to get config from storage')
storageManager.getData().then((obj) => {
  objectAssignPerfectly(STORAGE, obj)
})

storageManager.onDataChanged(async (changes) => {
  console.log('[background] storage changed!', changes)
  objectAssignPerfectly(STORAGE, await storageManager.getData())
})

// Web pages only. The Reader View is an extension page inside the tab; menu
// actions there would act on the page underneath and miss the highlights.
const PAGE_URL_PATTERNS = ["http://*/*", "https://*/*", "file:///*"];

// 创建右键菜单
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create(
      {
        id: "save-page-as-org",
        title: "Save Page as Org-Mode",
        contexts: ["page", "frame"],
        documentUrlPatterns: PAGE_URL_PATTERNS,
      }
    );

    chrome.contextMenus.create(
      {
        id: "save-page-as-org-folder",
        title: "Save Page as Org-Mode (With Images)",
        contexts: ["page", "frame"],
        documentUrlPatterns: PAGE_URL_PATTERNS,
      }
    );

    chrome.contextMenus.create({
      id: "copy-link-as-org-mode",
      title: "Copy Link as Org-Mode",
      contexts: ["link"],
      documentUrlPatterns: PAGE_URL_PATTERNS,
    });

    chrome.contextMenus.create({
      id: "copy-link-as-title-and-url",
      title: "Copy Link as Title + URL",
      contexts: ["link"],
      documentUrlPatterns: PAGE_URL_PATTERNS,
    });

    chrome.contextMenus.create({
      id: "copy-selection-as-org-mode",
      title: "Copy Selection as Org-Mode",
      contexts: ["selection"],
      documentUrlPatterns: PAGE_URL_PATTERNS,
    });

    chrome.contextMenus.create({
      id: "copy-current-page-url-as-org-mode",
      title: "Copy Page as Org-Mode Link",
      contexts: ["page"],
      documentUrlPatterns: PAGE_URL_PATTERNS,
    });

    chrome.contextMenus.create({
      id: "copy-page-as-title-and-url",
      title: "Copy Page as Title + URL",
      contexts: ["page"],
      documentUrlPatterns: PAGE_URL_PATTERNS,
    });

    chrome.contextMenus.create({
      id: "toggle-reader-mode",
      title: "Reader View",
      contexts: ["page"],
    });
  });
});

let lastTriggerMenuTimeStamp: number = Date.now()

// 添加一个辅助函数来等待标签页加载完成
async function waitForTabLoaded(tabId: number): Promise<void> {
  return new Promise((resolve) => {
    chrome.tabs.get(tabId, (tab) => {
      if (tab.status === 'complete') {
        resolve();
      } else {
        chrome.tabs.onUpdated.addListener(function listener(updatedTabId, info) {
          if (updatedTabId === tabId && info.status === 'complete') {
            chrome.tabs.onUpdated.removeListener(listener);
            resolve();
          }
        });
      }
    });
  });
}

// 检查是否可以在页面上执行脚本
async function canExecuteScript(tabId: number): Promise<boolean> {
  try {
    const tab = await chrome.tabs.get(tabId);
    return isScriptableUrl(tab.url);
  } catch (err: unknown) {
    console.error('Error checking tab:', err);
    return false;
  }
}

async function copySelectionAsOrgMode(tabId: number): Promise<void> {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ["dist/copy.js"]
  });

  await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      // @ts-ignore (main is defined in copy.js)
      return window.main();
    }
  });
}

/** Shared by the context menu, keyboard commands and the toolbar popup */
async function runPageAction(action: page_action_t, tab: chrome.tabs.Tab | undefined): Promise<void> {
  const title = PAGE_ACTIONS.find((a) => a.id === action)!.title;
  try {
    if (tab?.id === undefined) {
      throw new Error('No active tab found');
    }
    if (!await canExecuteScript(tab.id)) {
      throw new Error('Cannot execute script on this page');
    }
    switch (action) {
      case 'copy-selection-as-org-mode': return await copySelectionAsOrgMode(tab.id);
      case 'copy-current-page-url-as-org-mode': return await copyPageLinkAsOrgMode(tab);
      case 'copy-page-as-title-and-url': return await copyPageAsTitleAndUrl(tab);
      case 'save-page-as-org': return await savePageAsOrg(tab.id);
      case 'save-page-as-org-folder': return await savePageAsOrgFolder(tab.id);
      case 'toggle-reader-mode': return await toggleReaderMode(tab);
    }
  } catch (err: unknown) {
    console.error(`[runPageAction] ${action} failed:`, err);
    const errorMessage = err instanceof Error ? err.message : 'Unknown error';
    showBgNotification('Error', `${title} failed: ${errorMessage}`);
  }
}

async function copyPageLinkAsOrgMode(tab: chrome.tabs.Tab): Promise<void> {
  if (!tab.url || !tab.title) {
    throw new Error('Cannot get page information');
  }
  await bgCopyToClipboard(`[[${tab.url}][${tab.title}]]`, `<a href="${tab.url}">${tab.title}</a>`);
}

async function copyPageAsTitleAndUrl(tab: chrome.tabs.Tab): Promise<void> {
  if (!tab.url) {
    throw new Error('Cannot get page information');
  }
  const { org, html } = titleAndUrl(tab.title ?? '', tab.url);
  await bgCopyToClipboard(org, html);
}

async function copyLinkAsTitleAndUrl(info: chrome.contextMenus.OnClickData, tabId: number): Promise<void> {
  try {
    if (!await canExecuteScript(tabId)) {
      throw new Error('Cannot execute script on this page');
    }
    if (!info.linkUrl) {
      throw new TypeError('Missing link information');
    }
    const linkUrl = STORAGE.decodeUri ? exceptionSafeDecodeURI(info.linkUrl) : info.linkUrl;
    // Chrome gives no linkText for an image link; titleAndUrl then falls back to the url
    const linkText = (info as chrome.contextMenus.OnClickData & { linkText?: string }).linkText ?? '';
    const { org, html } = titleAndUrl(linkText, linkUrl);
    await bgCopyToClipboard(org, html);
  } catch (err: unknown) {
    console.error('Failed to process link:', err);
    const errorMessage = err instanceof Error ? err.message : 'Unknown error';
    showBgNotification('Error', `Failed to copy link: ${errorMessage}`);
  }
}

async function copyLinkAsOrgMode(info: chrome.contextMenus.OnClickData, tabId: number): Promise<void> {
  try {
    if (!await canExecuteScript(tabId)) {
      throw new Error('Cannot execute script on this page');
    }
    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      files: ["dist/copy-link.js"]
    });

    const linkInfo = info as chrome.contextMenus.OnClickData & {
      linkText: string;
      linkUrl: string;
    };

    if (!linkInfo.linkText || !linkInfo.linkUrl) {
      throw new TypeError('Missing link information');
    }

    const linkText = linkInfo.linkText.replace(/([\\`*_[\]<>])/g, "\\$1")
    let linkUrl = linkInfo.linkUrl

    console.log('Options ===>', STORAGE)
    if (STORAGE.decodeUri) {
      linkUrl = exceptionSafeDecodeURI(linkUrl)
    }
    bgCopyToClipboard(`[[${linkUrl}][${linkText}]]`, `<a href="${linkUrl}">${linkText}</a>`)
  } catch (err: unknown) {
    console.error('Failed to process link:', err);
    const errorMessage = err instanceof Error ? err.message : 'Unknown error';
    showBgNotification('Error', `Failed to copy link: ${errorMessage}`);
  }
}

chrome.contextMenus.onClicked.addListener(async (info: chrome.contextMenus.OnClickData, tab?: chrome.tabs.Tab) => {
  if (!tab?.id) return;
  if (info.menuItemId === "copy-link-as-org-mode") {
    await copyLinkAsOrgMode(info, tab.id);
  } else if (info.menuItemId === "copy-link-as-title-and-url") {
    await copyLinkAsTitleAndUrl(info, tab.id);
  } else if (isPageAction(info.menuItemId)) {
    await runPageAction(info.menuItemId, tab);
  }
})

chrome.commands.onCommand.addListener(async (command) => {
  if (!isPageAction(command)) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await runPageAction(command, tab);
});

// The toolbar icon opens dist/popup.html (manifest `action.default_popup`), so there is no action.onClicked.

chrome.runtime.onMessage.addListener((msg: any, sender, sendResponse) => {
  const message = msg as MyMsg;

  switch (message.type) {
    case 'showBgNotification': {
      showBgNotification(message.title, message.message);
      break;
    }
    case 'copyStringToClipboard': {
      console.log('listener: copy request', Date.now());
      // Return true to indicate we'll send a response asynchronously
      bgCopyToClipboard(message.org, message.html).then((success) => {
        sendResponse({ success });
      });
      return true; // Keep the message channel open for the async response
    }
    case 'savePageAsOrg': {
      if (sender.tab?.id !== undefined) { savePageAsOrg(sender.tab.id, message.page) }
      break;
    }
    case 'savePageAsOrgFolder': {
      if (sender.tab?.id !== undefined) { savePageAsOrgFolder(sender.tab.id, message.page) }
      break;
    }
    case 'runPageAction': {
      // Answer first: the popup closes on the reply, and the action may outlive it
      sendResponse({ ok: true });
      chrome.tabs.get(message.tabId)
        .then((tab) => runPageAction(message.action, tab), (err) => console.error('[runPageAction]', err));
      break;
    }
    case 'getReaderArticle': {
      if (sender.tab?.id === undefined) { break }
      // Only the extension can reach the host script, so the page cannot answer for it
      chrome.tabs.sendMessage(sender.tab.id, message, { frameId: 0 })
        .then(sendResponse, (err) => {
          console.error('[getReaderArticle]', err);
          sendResponse({ article: null });
        });
      return true;
    }
  }
});

function getDigest(str: string, maxLen: number): string {
  let final = str.substr(0, maxLen)
  if (str.length > maxLen) {
    final += '...'
  }
  return final
}
function showBgNotification(title: string, message: string) {
  console.log('showBgNotification(), method =', STORAGE.notificationMethod, Date.now(), title, message)
  if (STORAGE.notificationMethod === 'inPagePopup') {
    const safeTitle = title.replace(/[\n\r<>\\]/gi, '').replace(/["'`]/gi, "'")
    const safeMsg = message.replace(/[\n\r<>\\]/gi, '').replace(/["'`]/gi, "'")
    chrome.tabs.query({ active: true, currentWindow: true }).then((tabs) => {
      for (const tab of tabs) {
        if (tab.id === undefined) { return }
        msgManager.sendToTab(tab.id, {
          type: 'showInPageNotification',
          title: title,
          message: getDigest(message, 100),
          duration: 800
        })
      }
    })
    return
  }
  if (STORAGE.notificationMethod === 'notificationApi') {
    console.log('showBgNotification...')
    chrome.notifications.create('default', {
      title: title,
      type: 'basic',
      iconUrl: chrome.runtime.getURL("img/icon.png"),
      message: getDigest(message, 80),
    }, (notificationId) => {
      setTimeout(() => {
        chrome.notifications.clear(notificationId);
      }, 800);
    })
    console.log('showBgNotification finished.')
  }
}

/** This function is for background script only */
async function bgCopyToClipboard(text: string, html?: string): Promise<boolean> {
  console.log('bgCopyToClipboard() start', Date.now(), 'text ===', text);

  if (!text) {
    console.warn('text is empty, skip.', text);
    showBgNotification('Oops...', 'Got nothing to copy...');
    return false;
  }

  try {
    // Get the active tab
    console.log('Getting active tab...');
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab.id) throw new Error('No active tab found');
    console.log('Active tab found:', tab.id);

    // Execute copy in the active tab
    console.log('Executing copy script...');
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (textToCopy: string) => {
        return new Promise((resolve) => {
          console.log('Creating textarea...');
          const textarea = document.createElement('textarea');
          textarea.style.position = 'fixed';
          textarea.style.left = '-9999px';
          textarea.value = textToCopy;
          document.body.appendChild(textarea);

          try {
            console.log('Selecting text...');
            textarea.select();
            console.log('Executing copy command...');
            const success = document.execCommand('copy');
            console.log('Copy command result:', success);
            resolve(success);
          } catch (err) {
            console.error('Copy failed:', err);
            resolve(false);
          } finally {
            document.body.removeChild(textarea);
          }
        });
      },
      args: [text]
    });

    console.log('Script execution results:', results);
    const success = results && results[0] && results[0].result === true;
    if (success) {
      console.log('Copy successful, showing notification...');
      showBgNotification('Org-Mode Text Copied Successfully!', text);
      return true;
    } else {
      throw new Error('Copy operation failed');
    }
  } catch (err) {
    console.error('Failed to copy text:', err);
    showBgNotification('Copy Failed', 'Failed to copy text to clipboard');
    return false;
  }
}

// 将 Turndown 相关代码移到一个单独的内容脚本中
async function savePageAsOrg(tabId: number, page?: SavedPage) {
  try {
    let pageResult = page;
    if (!pageResult) {
      console.log('[savePageAsOrg] Injecting scripts...');
      // 先注入内容脚本
      await chrome.scripting.executeScript({
        target: { tabId: tabId },
        files: ['dist/defuddle.js', 'dist/content-script.js']
      });
      console.log('[savePageAsOrg] Scripts injected.');

      // 然后执行转换
      const results = await chrome.scripting.executeScript({
        target: { tabId: tabId },
        func: async (options) => {
          try {
            console.log('[content-script] Starting conversion...');
            // Use Defuddle to extract content
            let content = "";
            let title = document.title;
            let author = document.querySelector('meta[name="author"]')?.getAttribute('content') || '';
            let description = document.querySelector('meta[name="description"]')?.getAttribute('content') || '';
            let site = '';
            let domain = window.location.hostname;
            let published = '';
            let keywords = document.querySelector('meta[name="keywords"]')?.getAttribute('content') || '';
          
            if (window.Defuddle) {
                console.log('[content-script] Defuddle found, attempting parse...');
                try {
                    const defuddle = new window.Defuddle(document, {
                      url: document.URL,
                      language: options.defuddleLanguage || undefined,
                    });
                    const article = await defuddle.parseAsync();
                    if (article) {
                        console.log('[content-script] Defuddle success:', article);
                        if (article.content) content = article.content;
                        if (article.title) title = article.title;
                        if (article.author) author = article.author;
                        if (article.description) description = article.description;
                        if (article.site) site = article.site;
                        if (article.domain) domain = article.domain;
                        if (article.published) published = article.published;
                      
                        if (article.metaTags) {
                            const meta: any = article.metaTags;
                            const tags = meta.keywords || meta.news_keywords || meta.tags;
                            if (tags) {
                                keywords = Array.isArray(tags) ? tags.join(',') : tags;
                            }
                        }
                    } else {
                        console.warn('[content-script] Defuddle returned null article');
                    }
                } catch (e) {
                    const msg = e instanceof Error ? e.message : String(e);
                    console.error("[content-script] Defuddle failed:", e);
                }
            } else {
                console.warn('[content-script] window.Defuddle is undefined!');
            }

            if (!content) {
                console.log('[content-script] Fallback to simple extraction');
                // Fallback to simple selection
                const article = document.querySelector('article') || document.body;
                content = article.innerHTML;
            }

            // 创建一个临时的 div 来解析内容
            const div = document.createElement('div');
            div.innerHTML = content;

            // Aggressively remove title-like headers from the beginning
            const titleText = title.trim().toLowerCase();
            // Use live collection or loop carefully. Let's just check the first element repeatedly up to a limit.
            // Or strictly check first few children.
            let attempts = 0;
            while (div.firstElementChild && attempts < 3) {
                const el = div.firstElementChild;
                if (/^H[1-6]$/.test(el.tagName) || el.tagName === 'DIV' || el.tagName === 'P' || el.tagName === 'HEADER') {
                     const elText = el.textContent?.trim().toLowerCase() || '';
                     if (elText.length > 5 && (titleText.includes(elText) || elText.includes(titleText))) {
                         el.remove();
                         attempts++;
                         continue; // Check the next first element
                     }
                }
                break; // Stop if the first element doesn't match
            }

            // 使用注入的转换器
            // @ts-ignore
            // @ts-ignore
            const conversionOptions = {
              ...options,
              saveImages: false, // Force disable images for single file mode
              extractedImages: undefined
            };

            let orgContent = "";
            try {
                console.log('[content-script] Converting to Org...');
                orgContent = window.html2org.convert(div.innerHTML, conversionOptions);
                console.log('[content-script] Conversion success.');
            } catch (e) {
                console.error('[content-script] Conversion failed:', e);
                // If Defuddle content failed, try fallback to raw content
                console.log('[content-script] Retrying with raw body content...');
                const rawArticle = document.querySelector('article') || document.body;
                div.innerHTML = rawArticle.innerHTML;
                orgContent = window.html2org.convert(div.innerHTML, conversionOptions);
            }

            return {
              title,
              content: orgContent,
              extractedImages: [],
              url: document.URL,
              author,
              description,
              site,
              domain,
              published,
              keywords
            };
          } catch (err) {
            console.error('Error in content script:', err);
            return null;
          }
        },
        args: [{
          unorderedListMarker: STORAGE.ulBulletChar,
          orderedListMarker: STORAGE.olBulletChar,
          codeDelimiter: STORAGE.codeChar,
          listIndentSize: STORAGE.listIndentSize,
          codeBlockStyle: STORAGE.codeBlockStyle,
          decodeUri: STORAGE.decodeUri,
          squareBracketsInLink: STORAGE.squareBracketsInLink,
          ruby: STORAGE.rubyHandleMethod,
          saveImages: false, // Force false here too
          imagePathPrefix: STORAGE.imagePathPrefix,
          imageSaveSubfolder: STORAGE.imageSaveSubfolder,
          extractedImages: [],
          defuddleLanguage: STORAGE.defuddleLanguage
        }]
      });

      if (!results?.[0]?.result) {
        throw new Error('Failed to get page content');
      }
      pageResult = results[0].result as SavedPage;
    }

    const { title, content, url, author, keywords } = pageResult;

    // 构建最终的 org 文件内容
    let finalContent = `#+TITLE: ${cleanMetaText(title)}\n`;
    finalContent += `#+DATE: ${new Date().toISOString()}\n`;
    if (author && cleanMetaText(author)) finalContent += `#+AUTHOR: ${cleanMetaText(author)}\n`;
    finalContent += `#+SOURCE_URL: ${url}\n`;

    let keywordList: string[] = [];
    if (keywords) {
        keywordList = keywords.split(/,\s*/).map(cleanMetaText).filter(k => k);
        if (keywordList.length > 0) {
             finalContent += `#+KEYWORDS: ${keywordList.join(', ')}\n`;
        }
    }

    finalContent += `\n${content}`;

    const filename = orgFilename(title, author || '', keywordList);

    // The save page writes into the remembered default folder. The downloads API
    // cannot: its Save As dialog always opens in the Downloads folder.
    await openSavePage(tabId, { title, filename, content: finalContent, images: [] });

  } catch (err: unknown) {
    console.error('Failed to save page:', err);
    const errorMessage = err instanceof Error ? err.message : 'Unknown error';
    showBgNotification('Error', `Failed to save page: ${errorMessage}`);
  }
}

// The save page removes its entry only after a successful save. Entries left by
// tabs closed without saving pile up and eat the storage quota.
const SAVE_DATA_MAX_AGE_MS = 60 * 60 * 1000;

async function purgeStaleSaveData() {
  const all = await chrome.storage.local.get(null);
  const now = Date.now();
  const stale = Object.keys(all).filter(key => {
    const m = /^save_folder_(\d+)$/.exec(key);
    return m && now - Number(m[1]) > SAVE_DATA_MAX_AGE_MS;
  });
  if (stale.length > 0) await chrome.storage.local.remove(stale);
}

interface SaveData {
  title: string
  filename: string
  content: string
  images: { filename: string, base64: string }[]
}

// Both Save actions write through dist/save_folder.html, the only place that
// can use the File System Access API and the remembered default folder.
async function openSavePage(tabId: number, data: SaveData) {
  const dataId = `save_folder_${Date.now()}`;
  try {
    await purgeStaleSaveData();
    await chrome.storage.local.set({ [dataId]: data });
  } catch (e: any) {
    console.error("Storage set failed", e);
    showBgNotification('Error', `Failed to prepare data (likely too large): ${e.message}`);
    return;
  }
  // Open next to the source tab so closing the save page returns focus to it.
  const source = await chrome.tabs.get(tabId).catch(() => undefined);
  await chrome.tabs.create({
    url: `dist/save_folder.html?id=${dataId}`,
    ...(source ? { openerTabId: tabId, index: source.index + 1, windowId: source.windowId } : {}),
  });
}

async function savePageAsOrgFolder(tabId: number, page?: SavedPage) {
  try {
    // 1. Inject content script
    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      files: ['dist/defuddle.js', 'dist/content-script.js']
    });

    let extracted = page;
    if (!extracted) {
      // 2. Convert and Extract URLs
      const results = await chrome.scripting.executeScript({
        target: { tabId: tabId },
        func: async (options) => {
          try {
            // Use Defuddle to extract content
            let content = "";
            let title = document.title;
            let author = document.querySelector('meta[name="author"]')?.getAttribute('content') || '';
            let description = document.querySelector('meta[name="description"]')?.getAttribute('content') || '';
            let site = '';
            let domain = window.location.hostname;
            let published = '';
            let keywords = document.querySelector('meta[name="keywords"]')?.getAttribute('content') || '';
          
            if (window.Defuddle) {
                console.log('[content-script] Defuddle found, attempting parse...');
                try {
                    const defuddle = new window.Defuddle(document, {
                      url: document.URL,
                      language: options.defuddleLanguage || undefined,
                    });
                    const article = await defuddle.parseAsync();
                    if (article) {
                        console.log('[content-script] Defuddle success:', article);
                        if (article.content) content = article.content;
                        if (article.title) title = article.title;
                        if (article.author) author = article.author;
                        if (article.description) description = article.description;
                        if (article.site) site = article.site;
                        if (article.domain) domain = article.domain;
                        if (article.published) published = article.published;
                      
                        if (article.metaTags) {
                            const meta: any = article.metaTags;
                            const tags = meta.keywords || meta.news_keywords || meta.tags;
                            if (tags) {
                                keywords = Array.isArray(tags) ? tags.join(',') : tags;
                            }
                        }
                    } else {
                        console.warn('[content-script] Defuddle returned null article');
                    }
                } catch (e) {
                    const msg = e instanceof Error ? e.message : String(e);
                    console.error("[content-script] Defuddle failed:", e);
                }
            }

            if (!content) {
               const article = document.querySelector('article') || document.body;
               content = article.innerHTML;
            }

            const div = document.createElement('div');
            div.innerHTML = content;

            // Aggressively remove title-like headers from the beginning
            const titleText = title.trim().toLowerCase();
            let attempts = 0;
            while (div.firstElementChild && attempts < 3) {
                const el = div.firstElementChild;
                if (/^H[1-6]$/.test(el.tagName) || el.tagName === 'DIV' || el.tagName === 'P' || el.tagName === 'HEADER') {
                     const elText = el.textContent?.trim().toLowerCase() || '';
                     if (elText.length > 5 && (titleText.includes(elText) || elText.includes(titleText))) {
                         el.remove();
                         attempts++;
                         continue;
                     }
                }
                break;
            }

            // @ts-ignore
            const conversionOptions = {
              ...options,
              extractedImages: [] // Enable extraction
            };

            let orgContent = "";
            try {
                orgContent = window.html2org.convert(div.innerHTML, conversionOptions);
            } catch (e) {
                console.error('[content-script] Conversion failed:', e);
                const rawArticle = document.querySelector('article') || document.body;
                div.innerHTML = rawArticle.innerHTML;
                orgContent = window.html2org.convert(div.innerHTML, conversionOptions);
            }

            return {
              title,
              content: orgContent,
              extractedImages: conversionOptions.extractedImages || [],
              url: document.URL,
              author,
              description,
              site,
              domain,
              published,
              keywords
            };
          } catch (err) {
            console.error('Error in content script:', err);
            return null;
          }
        },
        args: [{
          unorderedListMarker: STORAGE.ulBulletChar,
          orderedListMarker: STORAGE.olBulletChar,
          codeDelimiter: STORAGE.codeChar,
          listIndentSize: STORAGE.listIndentSize,
          codeBlockStyle: STORAGE.codeBlockStyle,
          decodeUri: STORAGE.decodeUri,
          squareBracketsInLink: STORAGE.squareBracketsInLink,
          ruby: STORAGE.rubyHandleMethod,
          saveImages: true, // Always save images for this mode
          imagePathPrefix: STORAGE.imagePathPrefix,
          defuddleLanguage: STORAGE.defuddleLanguage
        }]
      });

      if (!results?.[0]?.result) throw new Error('Failed to get page content');
      extracted = results[0].result as SavedPage;
    }
    const result = extracted;
    
    console.log('[savePageAsOrgFolder] Extracted images:', result.extractedImages);

    // Convert relative URLs to absolute using the page URL
    const imageUrls = result.extractedImages.map((img: any) => {
      try {
        return new URL(img.src, result.url).href;
      } catch (e) {
        return img.src; // fallback to original if URL parsing fails
      }
    });

    // 3. Fetch Image Blobs (in content script context)
    let imagesData: { filename: string, base64: string }[] = [];
    if (imageUrls.length > 0) {
      // showBgNotification('Processing', `Downloading ${imageUrls.length} images...`); // Removed to avoid confusion
      try {
          const imageResults = await chrome.scripting.executeScript({
            target: { tabId: tabId },
            func: async (urls) => {
              if (window.html2org.fetchImagesAsBase64) {
                return await window.html2org.fetchImagesAsBase64(urls);
              }
              return [];
            },
            args: [imageUrls]
          });

          if (imageResults?.[0]?.result) {
            const fetchedData = imageResults[0].result as { filename: string, base64: string }[];
            console.log('[savePageAsOrgFolder] Fetched image data:', fetchedData);

            imagesData = result.extractedImages.map((img: any, index: number) => ({
              filename: img.filename,
              base64: fetchedData[index]?.base64 || ''
            })).filter((img: any) => img.base64);

            console.log('[savePageAsOrgFolder] Final image data with correct filenames:', imagesData);
          }
      } catch (e) {
          console.error("Failed to fetch images", e);
          showBgNotification('Warning', 'Failed to download images. Saving text only.');
          imagesData = [];
      }
    }

    // 4. Prepare Metadata and Filename
    let finalContent = `#+TITLE: ${cleanMetaText(result.title)}\n`;
    finalContent += `#+DATE: ${new Date().toISOString()}\n`;
    if (result.author && cleanMetaText(result.author)) finalContent += `#+AUTHOR: ${cleanMetaText(result.author)}\n`;
    finalContent += `#+SOURCE_URL: ${result.url}\n`;

    let keywordList: string[] = [];
    if (result.keywords) {
        keywordList = result.keywords.split(/,\s*/).map(cleanMetaText).filter(k => k);
        if (keywordList.length > 0) {
             finalContent += `#+KEYWORDS: ${keywordList.join(', ')}\n`;
        }
    }

    finalContent += `\n${result.content}`;

    const filename = orgFilename(result.title, result.author || '', keywordList);

    // 5. Hand over to the save page
    await openSavePage(tabId, {
        title: result.title,
        filename: filename,
        content: finalContent,
        images: imagesData
    });

  } catch (err: unknown) {
    console.error('Failed to save page:', err);
    const errorMessage = err instanceof Error ? err.message : 'Unknown error';
    showBgNotification('Error', `Failed to save page: ${errorMessage}`);
  }
}


async function toggleReaderMode(tab: chrome.tabs.Tab | undefined): Promise<void> {
  if (!tab || tab.id === undefined) { return }
  if (!await canExecuteScript(tab.id)) { return }
  // The Reader itself is an extension page the host script shows in an overlay
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ['dist/defuddle.js', 'dist/content-script.js', 'dist/reader-host.js'],
  })
  await msgManager.sendToTab(tab.id, { type: 'toggleReaderMode' })
}

function createDebounceFn(fn: () => any, debounceDurationMs: number): () => void {
  let timeoutId: number
  return () => {
    window.clearTimeout(timeoutId)
    timeoutId = window.setTimeout(() => {
      fn()
    }, debounceDurationMs)
  }
}
