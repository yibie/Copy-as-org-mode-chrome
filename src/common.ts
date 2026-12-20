/*!
 * Copyright (c) 2021 ono ono (kuanyui) All rights reserved.
 *
 * This Source Code Form is subject to the terms of the Mozilla Public License,
 * v. 2.0 (MPL-2.0). If a copy of the MPL was not distributed with this file,
 * You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * You may not remove or alter the substance of any license notices (including
 * copyright notices, patent notices, disclaimers of warranty, or limitations of
 * liability) contained within the Source Code Form of the Covered Software,
 * except that You may alter any license notices to the extent required to
 * remedy known factual inaccuracies. (Cited from MPL - 2.0, chapter 3.3)
 */

export type my_msg_t = 'showBgNotification' | 'showInPageNotification' | 'copyStringToClipboard' | 'toggleReaderMode' | 'savePageAsOrg' | 'savePageAsOrgFolder' | 'getReaderArticle' | 'runPageAction'

/** Actions on the active tab. The ids double as context menu and command ids. */
export const PAGE_ACTIONS = [
    { id: 'copy-selection-as-org-mode', title: 'Copy Selection as Org-Mode' },
    { id: 'copy-current-page-url-as-org-mode', title: 'Copy Page as Org-Mode Link' },
    { id: 'copy-page-as-title-and-url', title: 'Copy Page as Title + URL' },
    { id: 'save-page-as-org', title: 'Save Page as Org-Mode' },
    { id: 'save-page-as-org-folder', title: 'Save Page as Org-Mode (With Images)' },
    { id: 'toggle-reader-mode', title: 'Reader View' },
] as const
export type page_action_t = typeof PAGE_ACTIONS[number]['id']

export function isPageAction(id: unknown): id is page_action_t {
    return PAGE_ACTIONS.some((a) => a.id === id)
}

/** Scripts can only be injected into web pages */
export function isScriptableUrl(url: string | undefined): boolean {
    return /^https?:/.test(url ?? '')
}
export interface MyMsg_ShowNotification {
    type: 'showBgNotification' | 'showInPageNotification',
    title: string
    message: string
}
export interface MyMsg_CopyStringToClipboard {
    type: 'copyStringToClipboard',
    org: string
    html?: string
}
export interface MyMsg_ToggleReaderMode {
    type: 'toggleReaderMode'
}
/** A page already converted by the sender (the Reader View), so the background does not re-extract it. */
export interface SavedPage {
    title: string
    content: string
    url: string
    author: string
    keywords: string
    extractedImages: { src: string, filename: string }[]
}
export interface MyMsg_SavePageAsOrg {
    type: 'savePageAsOrg'
    page?: SavedPage
}
export interface MyMsg_SavePageAsOrgFolder {
    type: 'savePageAsOrgFolder'
    page?: SavedPage
}
/** From the Reader frame; the background relays it to the host script in the tab's top frame */
export interface MyMsg_GetReaderArticle {
    type: 'getReaderArticle'
}
/** From the toolbar popup; the background runs it on the active tab */
export interface MyMsg_RunPageAction {
    type: 'runPageAction'
    action: page_action_t
    tabId: number
}
export type MyMsg =
    MyMsg_ShowNotification |
    MyMsg_CopyStringToClipboard |
    MyMsg_ToggleReaderMode |
    MyMsg_SavePageAsOrg |
    MyMsg_SavePageAsOrgFolder |
    MyMsg_GetReaderArticle |
    MyMsg_RunPageAction
export class msgManager {
    static sendToTab<T extends MyMsg>(tabId: number, msg: T) {
        return chrome.tabs.sendMessage(tabId, msg) as Promise<T | void>
    }
    static sendToBg<T extends MyMsg>(msg: T) {
        return chrome.runtime.sendMessage(msg)
    }
}



export function imgToCanvasToDataUrl(imgEl: HTMLImageElement): Promise<string> {
    return new Promise((resolve) => {
        let img = new Image();
        img.setAttribute("crossorigin", "anonymous") // TODO: What is this?
        img.onload = function () {
            let canvas = document.createElement("canvas")
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            canvas.getContext("2d")!.drawImage(img, 0, 0);
            imgEl.setAttribute("src", canvas.toDataURL("image/png"));
            resolve(imgEl.src)
        }
    })
}
export function sleep(ms: number): Promise<boolean> {
    return new Promise((resolve) => {
        window.setTimeout(() => resolve(true), ms)
    })
}

function safeFetch(url: string, opts?: RequestInit): Promise<Response> {
    const abortCtrl = new AbortController()
    if (!opts) { opts = {} }
    opts.signal = abortCtrl.signal
    return Promise.race([
        fetch(url, opts).then(r => r).catch(err => {
            if (err && err.type === 'aborted') {  // aborted by AbortController
                return undefined as unknown as Response
            }
            console.log('[safeFetch] error, retry.', err)
            return safeFetch(url, opts)
        }),
        sleep(8000).then(_ => null)
    ]).then(r => {
        if (r === null) {
            console.log('[safeFetch] timeout (8s), abort the previous request and retry.')
            abortCtrl.abort()
            return safeFetch(url, opts)
        } else {
            return r
        }
    })
}

export async function fetchResourceAsDataUrl(url: string): Promise<string> {
    console.log(`fetching image ${url}`)
    const res = await safeFetch(url)
    const arrBuf = await res.arrayBuffer()
    const contentType = await res.headers.get('content-type');
    const base64 = arrayBufferToBase64(arrBuf)
    const dataUrl = `data:${contentType};base64,` + base64
    return dataUrl
}

function arrayBufferToBase64(arrBuf: ArrayBuffer) {
    var binary = '';
    var bytes = new Uint8Array(arrBuf)
    var len = bytes.byteLength;
    for (var i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
}